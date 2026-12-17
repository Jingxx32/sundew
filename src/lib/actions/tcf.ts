"use server";

import { syncReviewTarget } from "@/lib/review/service";
import { reviewDataEnabled, lockReviewOwner } from "@/lib/review/adapters";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  tcfSets,
  tcfQuestions,
  tcfAttempts,
  tcfQuestionAttempts,
  tcfLevelEnum,
  vocabularyGaps,
  vocabularyOccurrences,
} from "@/lib/db/schema";
import type { TcfPerLevel, TcfAttempt, TcfExplanationMeta } from "@/lib/db/schema";
import { eq, and, asc, desc, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  deriveTcfLearningSummary,
  isTcfMastered,
  isTcfReviewDue,
  type TcfLearningAttempt,
  type TcfQuestionLearningSummary,
} from "@/lib/tcf/learning";
import { requireUser } from "@/lib/auth/session";
import { assertTcfQuestionsInScope, requireTcfPractice, sampleSetCondition } from "@/lib/access/tcf-guard";
import { guestTcfSampleEnabled, isSetInScope, tcfAccessFor } from "@/lib/access/tcf-scope";
import { tcfTestLabel, type TcfTestRef } from "@/lib/tcf/test-label";
import { gradeExamAnswers } from "@/lib/tcf/exam-grading";
import { assertSyncAccount } from "@/lib/tcf/sync-identity";

export type TcfLevel = (typeof tcfLevelEnum.enumValues)[number];

/** The id the level bank shows for a question: its own, or that of the copy it duplicates.
 *  Mock exams keep every copy; the level bank and learning history count each question once. */
const bankIdOf = sql<string>`coalesce(${tcfQuestions.duplicateOfId}, ${tcfQuestions.id})`;

/** Maps each bank id, and every copy of it, to the bank id. */
async function withCopies(bankIds: string[]): Promise<Map<string, string>> {
  const bankIdById = new Map(bankIds.map((id) => [id, id]));
  if (bankIds.length === 0) return bankIdById;
  const copies = await db
    .select({ id: tcfQuestions.id, duplicateOfId: tcfQuestions.duplicateOfId })
    .from(tcfQuestions)
    .where(inArray(tcfQuestions.duplicateOfId, bankIds));
  for (const copy of copies) bankIdById.set(copy.id, copy.duplicateOfId!);
  return bankIdById;
}

export interface TcfSetWithCounts {
  id: string;
  testNumber: number;
  /** A free set (open to guests), numbered apart from the member bank. */
  free: boolean;
  /** "G-1" or "1": what the UI shows and `?test=` takes. */
  label: string;
  skill: "listening" | "reading";
  title: string;
  source: string | null;
  levelCounts: Record<TcfLevel, number>;
  totalCount: number;
  /** True when the caller may not open this test (a guest, outside the free sets). */
  locked: boolean;
}

export async function listTcfSets(skill: "listening" | "reading" = "listening"): Promise<TcfSetWithCounts[]> {
  const { sampleOnly } = await requireTcfPractice();
  const sets = await db
    .select()
    .from(tcfSets)
    .where(eq(tcfSets.skill, skill))
    .orderBy(desc(tcfSets.free), asc(tcfSets.testNumber));

  if (sets.length === 0) return [];

  const allQuestions = await db
    .select({ setId: tcfQuestions.setId, level: tcfQuestions.level })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(eq(tcfSets.skill, skill));

  const countsBySet: Record<string, Record<TcfLevel, number>> = {};
  for (const q of allQuestions) {
    if (!countsBySet[q.setId]) {
      countsBySet[q.setId] = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    }
    countsBySet[q.setId][q.level as TcfLevel]++;
  }

  return sets.map((s) => {
    const lc = countsBySet[s.id] ?? { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    return {
      id: s.id,
      testNumber: s.testNumber,
      free: s.free,
      label: tcfTestLabel(s),
      skill: s.skill,
      title: s.title,
      source: s.source,
      levelCounts: lc,
      totalCount: Object.values(lc).reduce((a, b) => a + b, 0),
      locked: !isSetInScope(sampleOnly ? "sample" : "full", s),
    };
  });
}

export interface TcfLevelSummary {
  level: TcfLevel;
  total: number;
  sets: number;
}

/** Aggregate across all sets for the overview cards */
export async function getTcfLevelSummaries(skill: "listening" | "reading" = "listening"): Promise<TcfLevelSummary[]> {
  const { sampleOnly } = await requireTcfPractice();
  const sets = await db
    .select({ id: tcfSets.id })
    .from(tcfSets)
    .where(and(eq(tcfSets.skill, skill), sampleSetCondition(sampleOnly)));
  if (sets.length === 0) return [];

  const questions = await db
    .select({ level: tcfQuestions.level })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, skill), isNull(tcfQuestions.duplicateOfId), sampleSetCondition(sampleOnly)));

  const counts: Record<TcfLevel, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
  for (const q of questions) {
    counts[q.level as TcfLevel]++;
  }

  const LEVELS: TcfLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
  return LEVELS.map((level) => ({ level, total: counts[level], sets: sets.length }));
}

export interface TcfLevelProgress {
  level: TcfLevel;
  /** Questions in this level, across every set. */
  total: number;
  /** Distinct questions answered at least once. */
  answered: number;
  /** Answered questions whose latest answer is correct. */
  correct: number;
  /** 0–100 over the latest answer of each answered question, or null if none. */
  accuracy: number | null;
  needsReview: number;
}

export interface TcfSetProgress {
  total: number;
  answered: number;
  /** Most recent whole-exam run of this set, if any. */
  lastExam: { score: number; total: number; answeredAt: Date } | null;
  /** Highest score / total over every whole-exam run of this set. */
  bestExam: { score: number; total: number } | null;
  /** Finished whole-exam runs of this set. */
  examRuns: number;
}

export interface TcfProgressOverview {
  byLevel: TcfLevelProgress[];
  /** Keyed by set id. */
  bySet: Record<string, TcfSetProgress>;
}

/**
 * One pass over a skill's questions and answer history, for the TCF overview.
 *
 * Accuracy deliberately uses each question's *latest* answer rather than all
 * attempts: a question drilled wrong three times and then learnt should read as
 * known, which is also the stance `deriveTcfLearningSummary` takes.
 */
export async function getTcfProgressOverview(
  skill: "listening" | "reading" = "listening",
): Promise<TcfProgressOverview> {
  const { user, sampleOnly } = await requireTcfPractice();
  const LEVELS: TcfLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const empty = (): TcfProgressOverview => ({
    byLevel: LEVELS.map((level) => ({ level, total: 0, answered: 0, correct: 0, accuracy: null, needsReview: 0 })),
    bySet: {},
  });

  const questions = await db
    .select({
      id: tcfQuestions.id,
      level: tcfQuestions.level,
      setId: tcfQuestions.setId,
      duplicateOfId: tcfQuestions.duplicateOfId,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, skill), sampleSetCondition(sampleOnly)));

  if (questions.length === 0) return empty();

  const [attempts, exams] = await Promise.all([
    db
      .select({
        id: tcfQuestionAttempts.id,
        questionId: tcfQuestionAttempts.questionId,
        bankId: bankIdOf,
        correct: tcfQuestionAttempts.correct,
        uncertain: tcfQuestionAttempts.uncertain,
        answeredAt: tcfQuestionAttempts.answeredAt,
      })
      .from(tcfQuestionAttempts)
      .innerJoin(tcfQuestions, eq(tcfQuestionAttempts.questionId, tcfQuestions.id))
      .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
      .where(and(eq(tcfSets.skill, skill), eq(tcfQuestionAttempts.userId, user.id), sampleSetCondition(sampleOnly))),
    db
      .select({
        setId: tcfAttempts.setId,
        score: tcfAttempts.score,
        total: tcfAttempts.total,
        answeredAt: tcfAttempts.answeredAt,
      })
      .from(tcfAttempts)
      .innerJoin(tcfSets, eq(tcfAttempts.setId, tcfSets.id))
      .where(and(
        eq(tcfAttempts.skill, skill),
        eq(tcfAttempts.userId, user.id),
        sampleSetCondition(sampleOnly),
      ))
      .orderBy(asc(tcfAttempts.answeredAt)),
  ]);

  const answeredIds = new Set(attempts.map((attempt) => attempt.questionId));
  // Levels count each question once, so an answer to any copy counts for the one the bank shows.
  const attemptsByBankId = new Map<string, TcfLearningAttempt[]>();
  for (const attempt of attempts) {
    const bucket = attemptsByBankId.get(attempt.bankId);
    if (bucket) bucket.push(attempt);
    else attemptsByBankId.set(attempt.bankId, [attempt]);
  }

  const now = new Date();
  const levelStats = new Map<TcfLevel, { total: number; answered: number; correct: number; needsReview: number }>(
    LEVELS.map((level) => [level, { total: 0, answered: 0, correct: 0, needsReview: 0 }]),
  );
  const bySet: Record<string, TcfSetProgress> = {};

  for (const question of questions) {
    const set = (bySet[question.setId] ??= { total: 0, answered: 0, lastExam: null, bestExam: null, examRuns: 0 });
    set.total += 1;
    if (answeredIds.has(question.id)) set.answered += 1;
    if (question.duplicateOfId) continue;

    const level = levelStats.get(question.level as TcfLevel)!;
    level.total += 1;

    const history = attemptsByBankId.get(question.id);
    if (!history) continue;

    const summary = deriveTcfLearningSummary(history);
    level.answered += 1;
    if (summary.latestCorrect) level.correct += 1;
    // "To retry" means due now everywhere, so level counts add up to the review card.
    if (isTcfReviewDue(summary, now)) level.needsReview += 1;
  }

  // Ordered ascending, so the last row for a set is its latest run.
  for (const exam of exams) {
    const set = exam.setId ? bySet[exam.setId] : undefined;
    if (!set) continue;
    set.lastExam = { score: exam.score, total: exam.total, answeredAt: exam.answeredAt };
    set.examRuns += 1;
    const best = set.bestExam;
    if (!best || exam.score / Math.max(exam.total, 1) > best.score / Math.max(best.total, 1)) {
      set.bestExam = { score: exam.score, total: exam.total };
    }
  }

  return {
    byLevel: LEVELS.map((level) => {
      const stats = levelStats.get(level)!;
      return {
        level,
        total: stats.total,
        answered: stats.answered,
        correct: stats.correct,
        accuracy: stats.answered === 0 ? null : Math.round((stats.correct / stats.answered) * 100),
        needsReview: stats.needsReview,
      };
    }),
    bySet,
  };
}

export interface TcfQuestionForDrill {
  id: string;
  setId: string;
  testNumber: number;
  /** "G-1" or "1" — see tcfTestLabel. */
  testLabel: string;
  orderIndex: number;
  level: TcfLevel;
  type: "image" | "spoken_options" | "dialogue" | "reading_mcq";
  questionText: string;
  options: string[];
  answer: number;
  transcript: string | null;
  transcriptEn: string | null;
  passage: string | null;
  translationEn: string | null;
  explanation: string | null;
  explanationMeta: TcfExplanationMeta | null;
  imagePath: string | null;
  audioPath: string | null;
  skillTags: string[] | null;
  /** Level bank only: the other sets this same question appears in. */
  alsoIn?: { testLabel: string; orderIndex: number }[];
}

export type TcfQuestionLearning = TcfQuestionLearningSummary & {
  questionId: string;
};

export type TcfDrillSessionKind = "10" | "20" | "review" | "all";

export type TcfQuestionAttemptHistory = {
  id: string;
  mode: "drill" | "review" | "exam";
  chosen: number;
  correct: boolean;
  uncertain: boolean;
  answeredAt: Date;
};

/** All questions of one test set, in exam order (1–39) */
export async function getTcfSetQuestions(
  skill: "listening" | "reading",
  test: TcfTestRef,
): Promise<TcfQuestionForDrill[]> {
  const { sampleOnly } = await requireTcfPractice();
  const rows = await db
    .select({
      id: tcfQuestions.id,
      setId: tcfQuestions.setId,
      testNumber: tcfSets.testNumber,
      free: tcfSets.free,
      orderIndex: tcfQuestions.orderIndex,
      level: tcfQuestions.level,
      type: tcfQuestions.type,
      questionText: tcfQuestions.questionText,
      options: tcfQuestions.options,
      answer: tcfQuestions.answer,
      transcript: tcfQuestions.transcript,
      transcriptEn: tcfQuestions.transcriptEn,
      passage: tcfQuestions.passage,
      translationEn: tcfQuestions.translationEn,
      explanation: tcfQuestions.explanation,
      explanationMeta: tcfQuestions.explanationMeta,
      imagePath: tcfQuestions.imagePath,
      audioPath: tcfQuestions.audioPath,
      skillTags: tcfQuestions.skillTags,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, skill), eq(tcfSets.free, test.free), eq(tcfSets.testNumber, test.testNumber), sampleSetCondition(sampleOnly)))
    .orderBy(asc(tcfQuestions.orderIndex));

  return rows.map(({ free, ...r }) => ({
    ...r,
    testLabel: tcfTestLabel({ free, testNumber: r.testNumber }),
    level: r.level as TcfLevel,
    type: r.type as TcfQuestionForDrill["type"],
    options: r.options as string[],
    answer: r.answer,
    skillTags: r.skillTags,
  }));
}

/** Resolve a question's skill + level from its id, so a bare `?q=<id>` deep link
 *  can open the correct drill group instead of falling back to listening/A2.
 *  A copy resolves to the question the level bank shows (`bankId`) and its level. */
export async function getTcfQuestionById(
  id: string,
): Promise<{ skill: "listening" | "reading"; level: TcfLevel; bankId: string } | null> {
  const { sampleOnly } = await requireTcfPractice();
  try {
    const row = (
      await db
        .select({ skill: tcfSets.skill, level: tcfQuestions.level, duplicateOfId: tcfQuestions.duplicateOfId })
        .from(tcfQuestions)
        .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
        .where(and(eq(tcfQuestions.id, id), sampleSetCondition(sampleOnly)))
        .limit(1)
    )[0];
    if (!row) return null;
    if (!row.duplicateOfId) return { skill: row.skill, level: row.level as TcfLevel, bankId: id };
    const bank = (
      await db.select({ level: tcfQuestions.level }).from(tcfQuestions).where(eq(tcfQuestions.id, row.duplicateOfId)).limit(1)
    )[0];
    return { skill: row.skill, level: (bank?.level ?? row.level) as TcfLevel, bankId: row.duplicateOfId };
  } catch {
    // Malformed id (not a uuid) → Postgres throws; treat as not found.
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Exam attempts — the only TCF signal that flows into progress       */
/* ------------------------------------------------------------------ */

export type TcfExamAnswer = { questionId: string; chosen: number; correct: boolean };

export async function recordTcfExamAttempt(input: {
  setId: string | null;
  skill: "listening" | "reading";
  testNumber: number;
  score: number;
  total: number;
  perLevel: TcfPerLevel;
  /** Per-question detail; unanswered questions are simply absent. */
  answers?: TcfExamAnswer[];
  requestKey?: string;
  /** The account the browser queued this answer under; a mismatch is rejected. */
  expectedUserId?: string;
}): Promise<void> {
  const { user, sampleOnly } = await requireTcfPractice();
  assertSyncAccount(user.id, input.expectedUserId);
  if (!input.setId || !Array.isArray(input.answers) || input.answers.length > 100) throw new Error("Invalid exam answers");
  if (input.requestKey && !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestKey)) throw new Error("Invalid request key");
  const [set] = await db.select({ id: tcfSets.id, skill: tcfSets.skill, testNumber: tcfSets.testNumber })
    .from(tcfSets).where(and(eq(tcfSets.id, input.setId), sampleSetCondition(sampleOnly))).limit(1);
  if (!set || set.skill !== input.skill || set.testNumber !== input.testNumber) throw new Error("Invalid exam set");
  const questions = await db.select({ id: tcfQuestions.id, answer: tcfQuestions.answer,
    options: tcfQuestions.options, level: tcfQuestions.level }).from(tcfQuestions)
    .where(eq(tcfQuestions.setId, set.id));
  const { graded, total, score, perLevel } = gradeExamAnswers(questions, input.answers);
  const requestHash = createHash("sha256").update(JSON.stringify({ setId: set.id,
    answers: graded.map(({ questionId, chosen }) => ({ questionId, chosen })).sort((a, b) => a.questionId.localeCompare(b.questionId)) })).digest("hex");
  await db.transaction(async (tx) => {
    if (reviewDataEnabled()) await lockReviewOwner(tx,user.id);
    const [attempt] = await tx
      .insert(tcfAttempts)
      .values({
        userId: user.id,
        setId: set.id,
        skill: set.skill,
        testNumber: set.testNumber,
        score,
        total,
        perLevel,
        requestKey: input.requestKey ?? null,
        requestHash,
      })
      .onConflictDoNothing({ target: [tcfAttempts.userId, tcfAttempts.requestKey] })
      .returning({ id: tcfAttempts.id });
    if (!attempt) {
      const [existing] = await tx.select({ requestHash: tcfAttempts.requestHash }).from(tcfAttempts)
        .where(and(eq(tcfAttempts.userId, user.id), eq(tcfAttempts.requestKey, input.requestKey!))).limit(1);
      if (!existing || existing.requestHash !== requestHash) throw new Error("Request key was reused with different exam answers");
      return;
    }
    if (graded.length > 0) {
      await tx.insert(tcfQuestionAttempts).values(
        graded.map((a) => ({
          userId: user.id,
          questionId: a.questionId,
          mode: "exam" as const,
          examAttemptId: attempt.id,
          chosen: a.chosen,
          correct: a.correct,
          gradeVersion: 1,
        })),
      );
    }
    if (reviewDataEnabled()) for (const answer of graded) await syncReviewTarget(tx,user.id,"tcf",answer.questionId);
  });
  revalidatePath("/listening");
  revalidatePath("/reading");
  revalidatePath("/progress");
  revalidatePath("/today");
}

/** Drill write-through: one row per answered question. Fire-and-forget from
 *  the client — no revalidate, the drill page keeps its own local state. */
export async function recordTcfQuestionAttempt(input: {
  questionId: string;
  chosen: number;
  /** Kept for call-site compatibility; the server always calculates this from the stored answer. */
  correct?: boolean;
  uncertain?: boolean;
  mode?: "drill" | "review";
  requestKey?: string;
  /** The account the browser queued this answer under; a mismatch is rejected. */
  expectedUserId?: string;
}): Promise<void> {
  const { user, sampleOnly } = await requireTcfPractice();
  assertSyncAccount(user.id, input.expectedUserId);
  await assertTcfQuestionsInScope(sampleOnly, [input.questionId]);
  if (input.requestKey && !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestKey)) throw new Error("Invalid request key");
  if (!Number.isInteger(input.chosen)) throw new Error("Réponse invalide.");
  const chosen = input.chosen;
  const [question] = await db
    .select({ answer: tcfQuestions.answer, options: tcfQuestions.options })
    .from(tcfQuestions)
    .where(eq(tcfQuestions.id, input.questionId))
    .limit(1);
  if (!question) throw new Error("Question TCF introuvable.");
  if (chosen < 0 || chosen >= question.options.length) throw new Error("Invalid choice");
  const mode = input.mode ?? "drill";
  const requestHash = createHash("sha256").update(JSON.stringify({ questionId: input.questionId, chosen,
    uncertain: input.uncertain === true, mode })).digest("hex");

  await db.transaction(async tx => {
    if (reviewDataEnabled()) await lockReviewOwner(tx,user.id);
  const [inserted] = await tx.insert(tcfQuestionAttempts).values({
    userId: user.id,
    questionId: input.questionId,
    mode,
    chosen,
    correct: chosen === question.answer,
    uncertain: input.uncertain ?? false,
    gradeVersion: 1,
    requestKey: input.requestKey ?? null,
    requestHash,
  }).onConflictDoNothing({ target: [tcfQuestionAttempts.userId, tcfQuestionAttempts.requestKey] })
    .returning({ id: tcfQuestionAttempts.id });
  if (!inserted) {
    const [existing] = await tx.select({ requestHash: tcfQuestionAttempts.requestHash })
      .from(tcfQuestionAttempts).where(and(eq(tcfQuestionAttempts.userId, user.id), eq(tcfQuestionAttempts.requestKey, input.requestKey!))).limit(1);
    if (!existing || existing.requestHash !== requestHash) throw new Error("Request key was reused with different answers");
  }
    if (reviewDataEnabled()) await syncReviewTarget(tx,user.id,"tcf",input.questionId);
  });
  revalidateTcfLearningPaths();
}

function assertUuid(id: string, label: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error(`${label} invalide.`);
  }
}

/** Removes exactly one historical answer. Learning summaries are always
 * derived from the remaining rows, so there is no cache to repair. */
export async function deleteTcfQuestionAttempt(attemptId: string): Promise<void> {
  const { user, sampleOnly } = await requireTcfPractice();
  assertUuid(attemptId, "Identifiant de tentative");
  if (sampleOnly) {
    const [own] = await db.select({ questionId: tcfQuestionAttempts.questionId }).from(tcfQuestionAttempts)
      .where(and(eq(tcfQuestionAttempts.id, attemptId), eq(tcfQuestionAttempts.userId, user.id))).limit(1);
    if (own) await assertTcfQuestionsInScope(sampleOnly, [own.questionId]);
  }
  await db.transaction(async tx => {
    if (reviewDataEnabled()) await lockReviewOwner(tx,user.id);
    const removed = await tx.delete(tcfQuestionAttempts)
      .where(and(eq(tcfQuestionAttempts.id,attemptId),eq(tcfQuestionAttempts.userId,user.id))).returning();
    if (reviewDataEnabled() && removed[0]) await syncReviewTarget(tx,user.id,"tcf",removed[0].questionId);
  });
  revalidateTcfLearningPaths();
}

/** Deliberately separate from deleting one row: callers must ask the learner
 * for a second explicit confirmation before invoking it. */
export async function resetTcfQuestionLearningHistory(questionId: string): Promise<void> {
  const { user, sampleOnly } = await requireTcfPractice();
  assertUuid(questionId, "Identifiant de question");
  await assertTcfQuestionsInScope(sampleOnly, [questionId]);
  await db.transaction(async tx => {
    if (reviewDataEnabled()) await lockReviewOwner(tx,user.id);
    const ids = [...(await withCopies([questionId])).keys()];
    await tx.delete(tcfQuestionAttempts).where(and(inArray(tcfQuestionAttempts.questionId,ids),eq(tcfQuestionAttempts.userId,user.id)));
    if (reviewDataEnabled()) for (const id of ids) await syncReviewTarget(tx,user.id,"tcf",id);
  });
  revalidateTcfLearningPaths();
}

/** Clears the caller's practice answers (every mode) for one skill × level.
 *  Exam totals, notebook cards, tutor messages and vocabulary are kept. */
export async function resetTcfLevelProgress(
  skill: "listening" | "reading",
  level: TcfLevel,
): Promise<{ deleted: number }> {
  const { user, sampleOnly } = await requireTcfPractice();
  if (skill !== "listening" && skill !== "reading") throw new Error("Unknown skill.");
  if (!(tcfLevelEnum.enumValues as readonly string[]).includes(level)) throw new Error("Unknown level.");
  const questions = await db
    .select({ id: tcfQuestions.id })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, skill), eq(tcfQuestions.level, level), isNull(tcfQuestions.duplicateOfId), sampleSetCondition(sampleOnly)));
  if (questions.length === 0) return { deleted: 0 };
  const ids = [...(await withCopies(questions.map((question) => question.id))).keys()];
  const deleted = await db.transaction(async (tx) => {
    if (reviewDataEnabled()) await lockReviewOwner(tx, user.id);
    const removed = await tx
      .delete(tcfQuestionAttempts)
      .where(and(eq(tcfQuestionAttempts.userId, user.id), inArray(tcfQuestionAttempts.questionId, ids)))
      .returning({ questionId: tcfQuestionAttempts.questionId });
    if (reviewDataEnabled()) {
      for (const questionId of new Set(removed.map((row) => row.questionId))) {
        await syncReviewTarget(tx, user.id, "tcf", questionId);
      }
    }
    return removed.length;
  });
  revalidateTcfLearningPaths();
  return { deleted };
}

function revalidateTcfLearningPaths(): void {
  revalidatePath("/listening");
  revalidatePath("/reading");
  revalidatePath("/tcf/drill");
  revalidatePath("/tcf/review");
  revalidatePath("/progress");
  revalidatePath("/review");
  revalidatePath("/today");
}

/** Learning facts intentionally exclude mock-exam attempts. This keeps the
 * exam score history independent from the learner-controlled drill loop. */
export async function getTcfQuestionLearning(
  skill: "listening" | "reading",
  level: TcfLevel,
): Promise<TcfQuestionLearning[]> {
  const { user, sampleOnly } = await requireTcfPractice();
  const questions = await db
    .select({ id: tcfQuestions.id })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, skill), eq(tcfQuestions.level, level), isNull(tcfQuestions.duplicateOfId), sampleSetCondition(sampleOnly)));
  if (questions.length === 0) return [];

  const ids = questions.map((question) => question.id);
  // An answer to a copy (say, in a mock exam) counts for the question the bank shows.
  const bankIdById = await withCopies(ids);
  const attempts = await db
    .select({
      id: tcfQuestionAttempts.id,
      questionId: tcfQuestionAttempts.questionId,
      correct: tcfQuestionAttempts.correct,
      uncertain: tcfQuestionAttempts.uncertain,
      answeredAt: tcfQuestionAttempts.answeredAt,
    })
    .from(tcfQuestionAttempts)
    .where(
      and(
        eq(tcfQuestionAttempts.userId, user.id),
        inArray(tcfQuestionAttempts.questionId, [...bankIdById.keys()]),
        or(inArray(tcfQuestionAttempts.mode, ["drill", "review"]),
          and(eq(tcfQuestionAttempts.mode, "exam"), eq(tcfQuestionAttempts.gradeVersion, 1))),
      ),
    );

  const byQuestion = new Map<string, typeof attempts>();
  for (const attempt of attempts) {
    const bankId = bankIdById.get(attempt.questionId)!;
    const history = byQuestion.get(bankId) ?? [];
    history.push(attempt);
    byQuestion.set(bankId, history);
  }

  return ids.map((questionId) => ({
    questionId,
    ...deriveTcfLearningSummary(byQuestion.get(questionId) ?? []),
  }));
}

export async function getTcfQuestionHistory(questionId: string): Promise<TcfQuestionAttemptHistory[]> {
  const { user, sampleOnly } = await requireTcfPractice();
  assertUuid(questionId, "Identifiant de question");
  const ids = [...(await withCopies([questionId])).keys()];
  const rows = await db
    .select({
      id: tcfQuestionAttempts.id,
      mode: tcfQuestionAttempts.mode,
      chosen: tcfQuestionAttempts.chosen,
      correct: tcfQuestionAttempts.correct,
      uncertain: tcfQuestionAttempts.uncertain,
      answeredAt: tcfQuestionAttempts.answeredAt,
    })
    .from(tcfQuestionAttempts)
    .innerJoin(tcfQuestions, eq(tcfQuestionAttempts.questionId, tcfQuestions.id))
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(
      and(
        inArray(tcfQuestionAttempts.questionId, ids),
        eq(tcfQuestionAttempts.userId, user.id),
        sampleSetCondition(sampleOnly),
      ),
    )
    .orderBy(desc(tcfQuestionAttempts.answeredAt));
  return rows.map((row) => ({ ...row, mode: row.mode as TcfQuestionAttemptHistory["mode"] }));
}

function schedulingRank(summary: TcfQuestionLearningSummary, now: Date): number {
  if (isTcfReviewDue(summary, now)) return 0;
  if (summary.status === "unseen") return 1;
  if (summary.status === "in_progress") return 2;
  return 3;
}

/** Produces a non-repeating, bounded drill round within one skill × level. */
export async function getTcfScheduledDrillQuestions(
  skill: "listening" | "reading",
  level: TcfLevel,
  kind: TcfDrillSessionKind,
): Promise<{ questions: TcfQuestionForDrill[]; learning: TcfQuestionLearning[] }> {
  // Both question sources below apply the caller's scope themselves.
  const { user } = await requireTcfPractice();
  const [questions, learning, gapQuestionRows] = await Promise.all([
    getTcfDrillQuestions(skill, level),
    getTcfQuestionLearning(skill, level),
    db
      .selectDistinct({ questionId: vocabularyOccurrences.tcfQuestionId })
      .from(vocabularyOccurrences)
      .innerJoin(
        vocabularyGaps,
        and(
          eq(vocabularyOccurrences.userId, vocabularyGaps.userId),
          eq(vocabularyOccurrences.lemma, vocabularyGaps.lemma),
        ),
      )
      .where(
        and(
          eq(vocabularyOccurrences.userId, user.id),
          eq(vocabularyGaps.userId, user.id),
          eq(vocabularyGaps.status, "active"),
          isNotNull(vocabularyOccurrences.tcfQuestionId),
        ),
      ),
  ]);
  const gapQuestionIds = new Set(gapQuestionRows.map((r) => r.questionId));
  const summaryById = new Map(learning.map((summary) => [summary.questionId, summary]));
  const now = new Date();
  const eligible = questions.filter((question) => {
    const summary = summaryById.get(question.id);
    return kind !== "review" || Boolean(summary && isTcfReviewDue(summary, now));
  });
  const ordered = eligible
    .map((question, position) => ({
      question,
      summary: summaryById.get(question.id)!,
      // `getTcfDrillQuestions` already returns exam order (test number, then
      // question number); keeping the position makes that the tie-breaker.
      position,
    }))
    .sort((a, b) => {
      // "Toutes" browses the whole group and drops nothing, so ranking there
      // would only scatter answered questions to the end of an otherwise
      // sequential walk — and strand a `?q=` deep link on the last position.
      const rankDifference = kind === "all" ? 0 : schedulingRank(a.summary, now) - schedulingRank(b.summary, now);
      if (rankDifference !== 0) return rankDifference;
      const gapBoost = Number(gapQuestionIds.has(b.question.id)) - Number(gapQuestionIds.has(a.question.id));
      if (kind !== "all" && gapBoost !== 0) return gapBoost;
      if (isTcfReviewDue(a.summary, now) && isTcfReviewDue(b.summary, now)) {
        return (a.summary.lastAnsweredAt?.getTime() ?? 0) - (b.summary.lastAnsweredAt?.getTime() ?? 0);
      }
      return a.position - b.position;
    });
  const size = kind === "10" ? 10 : kind === "20" ? 20 : ordered.length;
  return { questions: ordered.slice(0, size).map(({ question }) => question), learning };
}

export async function getTcfReviewCount(
  skill: "listening" | "reading",
  level?: TcfLevel,
): Promise<number> {
  const user = await requireUser();
  // Shown outside the gated pages, so a locked caller gets 0 instead of an error.
  if (tcfAccessFor(user.access, guestTcfSampleEnabled()) === "none") return 0;
  if (level) {
    const now = new Date();
    return (await getTcfQuestionLearning(skill, level)).filter((summary) => isTcfReviewDue(summary, now)).length;
  }
  const levels: TcfLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const counts = await Promise.all(levels.map((currentLevel) => getTcfReviewCount(skill, currentLevel)));
  return counts.reduce((total, count) => total + count, 0);
}

/** Questions once missed and now stable, across the six levels. */
export async function getTcfMasteredCount(skill: "listening" | "reading"): Promise<number> {
  // Scoped by getTcfQuestionLearning; only the gated skill page asks.
  await requireTcfPractice();
  const levels: TcfLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const counts = await Promise.all(
    levels.map(async (level) => (await getTcfQuestionLearning(skill, level)).filter(isTcfMastered).length),
  );
  return counts.reduce((total, count) => total + count, 0);
}

export async function getTcfReviewQueue(filters: {
  skill?: "listening" | "reading";
  level?: TcfLevel;
  tag?: string;
} = {}): Promise<Array<TcfQuestionForDrill & { skill: "listening" | "reading"; learning: TcfQuestionLearning }>> {
  // Scoped by getTcfScheduledDrillQuestions.
  await requireTcfPractice();
  const skills: Array<"listening" | "reading"> = filters.skill ? [filters.skill] : ["listening", "reading"];
  const levels: TcfLevel[] = filters.level ? [filters.level] : ["A1", "A2", "B1", "B2", "C1", "C2"];
  const groups = await Promise.all(skills.flatMap((skill) => levels.map(async (level) => {
    const session = await getTcfScheduledDrillQuestions(skill, level, "review");
    const learningById = new Map(session.learning.map((item) => [item.questionId, item]));
    return session.questions.map((question) => ({ question, learning: learningById.get(question.id)!, skill }));
  })));
  return groups.flat().filter(({ question }) => !filters.tag || question.skillTags?.includes(filters.tag)).map(({ question, learning, skill }) => ({ ...question, learning, skill }));
}

/** One question in review-centre shape, even after answering it took it out of the queue —
 *  so the learner keeps reading its explanation until they choose to move on. */
export async function getTcfReviewItem(
  questionId: string,
): Promise<(TcfQuestionForDrill & { skill: "listening" | "reading"; learning: TcfQuestionLearning }) | null> {
  // Out-of-scope ids resolve to null in getTcfQuestionById, like unknown ones.
  await requireTcfPractice();
  const target = await getTcfQuestionById(questionId);
  if (!target) return null;
  const session = await getTcfScheduledDrillQuestions(target.skill, target.level, "all");
  const question = session.questions.find((item) => item.id === target.bankId);
  const learning = session.learning.find((item) => item.questionId === target.bankId);
  return question && learning ? { ...question, learning, skill: target.skill } : null;
}

/** The level of the learner's latest answer in one skill, for that skill page's "Resume" row. */
export async function getLastTcfPractice(skill: "listening" | "reading"): Promise<{ level: TcfLevel; answeredAt: Date } | null> {
  const { user, sampleOnly } = await requireTcfPractice();
  const row = (
    await db
      .select({
        // A copy answered in a mock exam resumes at the level of the question the bank shows.
        level: sql<TcfLevel>`(select bank.level from tcf_questions bank where bank.id = ${bankIdOf})`,
        answeredAt: tcfQuestionAttempts.answeredAt,
      })
      .from(tcfQuestionAttempts)
      .innerJoin(tcfQuestions, eq(tcfQuestionAttempts.questionId, tcfQuestions.id))
      .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
      .where(and(eq(tcfQuestionAttempts.userId, user.id), eq(tcfSets.skill, skill), sampleSetCondition(sampleOnly)))
      .orderBy(desc(tcfQuestionAttempts.answeredAt))
      .limit(1)
  )[0];
  return row ? { level: row.level as TcfLevel, answeredAt: row.answeredAt } : null;
}

/** Question ids of a drill group with at least one recorded attempt — the
 *  DB-derived "done" marks that replaced the old localStorage set. */
export async function getTcfDoneQuestionIds(
  skill: "listening" | "reading",
  level: TcfLevel,
): Promise<string[]> {
  const { user, sampleOnly } = await requireTcfPractice();
  const rows = await db
    .selectDistinct({ questionId: tcfQuestionAttempts.questionId })
    .from(tcfQuestionAttempts)
    .innerJoin(tcfQuestions, eq(tcfQuestionAttempts.questionId, tcfQuestions.id))
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(
      and(
        eq(tcfSets.skill, skill),
        eq(tcfQuestions.level, level),
        eq(tcfQuestionAttempts.userId, user.id),
        sampleSetCondition(sampleOnly),
      ),
    );
  return rows.map((r) => r.questionId);
}

export async function listRecentTcfAttempts(limit = 10): Promise<(TcfAttempt & { testLabel: string })[]> {
  const user = await requireUser();
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  if (scope === "none") return [];
  const rows = await db
    .select({ attempt: tcfAttempts, free: tcfSets.free })
    .from(tcfAttempts)
    .innerJoin(tcfSets, eq(tcfAttempts.setId, tcfSets.id))
    .where(and(eq(tcfAttempts.userId, user.id), sampleSetCondition(scope === "sample")))
    .orderBy(desc(tcfAttempts.answeredAt))
    .limit(limit);
  return rows.map(({ attempt, free }) => ({ ...attempt, testLabel: tcfTestLabel({ free, testNumber: attempt.testNumber }) }));
}

export async function getTcfDrillQuestions(
  skill: "listening" | "reading",
  level: TcfLevel,
): Promise<TcfQuestionForDrill[]> {
  const { sampleOnly } = await requireTcfPractice();
  const rows = await db
    .select({
      id: tcfQuestions.id,
      setId: tcfQuestions.setId,
      testNumber: tcfSets.testNumber,
      free: tcfSets.free,
      orderIndex: tcfQuestions.orderIndex,
      level: tcfQuestions.level,
      type: tcfQuestions.type,
      questionText: tcfQuestions.questionText,
      options: tcfQuestions.options,
      answer: tcfQuestions.answer,
      transcript: tcfQuestions.transcript,
      transcriptEn: tcfQuestions.transcriptEn,
      passage: tcfQuestions.passage,
      translationEn: tcfQuestions.translationEn,
      explanation: tcfQuestions.explanation,
      explanationMeta: tcfQuestions.explanationMeta,
      imagePath: tcfQuestions.imagePath,
      audioPath: tcfQuestions.audioPath,
      skillTags: tcfQuestions.skillTags,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, skill), eq(tcfQuestions.level, level), isNull(tcfQuestions.duplicateOfId), sampleSetCondition(sampleOnly)))
    .orderBy(desc(tcfSets.free), asc(tcfSets.testNumber), asc(tcfQuestions.orderIndex));

  const copies = rows.length === 0 ? [] : await db
    .select({
      duplicateOfId: tcfQuestions.duplicateOfId,
      testNumber: tcfSets.testNumber,
      free: tcfSets.free,
      orderIndex: tcfQuestions.orderIndex,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(inArray(tcfQuestions.duplicateOfId, rows.map((r) => r.id)), sampleSetCondition(sampleOnly)))
    .orderBy(desc(tcfSets.free), asc(tcfSets.testNumber), asc(tcfQuestions.orderIndex));
  const alsoIn = new Map<string, { testLabel: string; orderIndex: number }[]>();
  for (const copy of copies) {
    const list = alsoIn.get(copy.duplicateOfId!) ?? [];
    list.push({ testLabel: tcfTestLabel(copy), orderIndex: copy.orderIndex });
    alsoIn.set(copy.duplicateOfId!, list);
  }

  return rows.map(({ free, ...r }) => ({
    ...r,
    alsoIn: alsoIn.get(r.id) ?? [],
    testLabel: tcfTestLabel({ free, testNumber: r.testNumber }),
    level: r.level as TcfLevel,
    type: r.type as TcfQuestionForDrill["type"],
    options: r.options as string[],
    answer: r.answer,
    skillTags: r.skillTags,
  }));
}
