"use server";

import { randomUUID } from "node:crypto";
import { and, count, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { tcfTestLabel } from "@/lib/tcf/test-label";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  writingTasks,
  submissions,
  documents,
  tcfWritingTasks,
  errors,
  tcfQuestions,
  tcfSets,
} from "@/lib/db/schema";
import { generateTask } from "@/lib/ai/task";
import { runFeedback, saveSubmission } from "@/lib/writing/feedback-runner";
import { scoreAttemptContaining } from "@/lib/tcf-writing/scoring";
import { buildLearnerProfile } from "@/lib/actions/learner-profile";
import { ERROR_TAXONOMY } from "@/lib/taxonomy";
import type { ErrorCategory } from "@/lib/taxonomy";
import { getProductionGapLemmas } from "@/lib/actions/vocab-gaps";
import { requireUser } from "@/lib/auth/session";
import { requireFeature } from "@/lib/access/guard";
import { assertTcfQuestionsInScope, requireTcfPractice } from "@/lib/access/tcf-guard";
import { assertAiBudget } from "@/lib/access/ai-guard";
import { canUse } from "@/lib/access/features";
import { UserFacingError } from "@/lib/user-error";
import { ESSAY_MAX_CHARS } from "@/lib/writing/essay-limit";

const ARCHIVE_PLACEHOLDER_TITLE = "(Targeted practice from your error archive)";
const ARCHIVE_PLACEHOLDER_TYPE = "personal";
const ARCHIVE_PLACEHOLDER_CONTENT =
  "This task is generated from the student's error archive, not a specific document.";

export type GenerateTaskOptions = {
  /** Subcategory ids forced into the final `target_grammar` (pinned-first, capped at 3). */
  pinnedGrammar?: string[];
  /** For logging/debug only — task generation source. */
  source?: "document" | "vocab" | "archive";
};

export async function generateWritingTask(
  documentId: string | null,
  vocabWords: string[] = [],
  opts?: GenerateTaskOptions,
): Promise<string> {
  const user = await requireFeature("ai");
  await assertAiBudget("generate");
  const [doc, profile] = await Promise.all([
    documentId
      ? db
          .select()
          .from(documents)
          .where(and(eq(documents.id, documentId), eq(documents.userId, user.id)))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    buildLearnerProfile(),
  ]);

  if (documentId && !doc) throw new Error("Document not found");

  const targetLemmas = await getProductionGapLemmas();
  const result = await generateTask(
    doc?.title ?? ARCHIVE_PLACEHOLDER_TITLE,
    doc?.type ?? ARCHIVE_PLACEHOLDER_TYPE,
    doc?.content ?? ARCHIVE_PLACEHOLDER_CONTENT,
    doc?.estimatedLevel ?? profile.cefrLevel,
    vocabWords,
    { profile, targetLemmas },
  );

  // Enforce target_words constraint (PRD §7.3.3):
  // Must be a subset of collected vocab; ≤5 words → use all; >5 → AI picks subset (min 3).
  let targetWords = result.target_words;
  if (vocabWords.length > 0) {
    const collected = vocabWords.map((w) => w.toLowerCase());
    const filtered = targetWords.filter((w) => collected.includes(w.toLowerCase()));
    if (vocabWords.length <= 5) {
      targetWords = vocabWords;
    } else {
      targetWords = filtered.length >= 3 ? filtered : vocabWords.slice(0, 3);
    }
  }

  // Pinned grammar overrides AI's picks: pinned first, then AI's choices, capped at 3.
  let targetGrammar = result.target_grammar;
  if (opts?.pinnedGrammar && opts.pinnedGrammar.length > 0) {
    targetGrammar = [
      ...new Set([...opts.pinnedGrammar, ...result.target_grammar]),
    ].slice(0, 3);
  }

  const id = randomUUID();
  await db.insert(writingTasks).values({
    id,
    userId: user.id,
    documentId: documentId ?? null,
    promptEn: result.prompt_en,
    targetWords,
    targetGrammar,
    targetLemmas: targetLemmas.length ? targetLemmas : null,
    difficulty: result.difficulty,
    minWordCount: result.min_word_count,
    maxWordCount: result.max_word_count,
  });

  return id;
}

/* ------------------------------------------------------------------ */
/*  practiceFromPattern — Practice button on Progress page             */
/* ------------------------------------------------------------------ */

export async function practiceFromPattern(
  category: ErrorCategory,
  subcategory: string,
): Promise<string> {
  await requireFeature("ai");
  await assertAiBudget("generate");
  const def = ERROR_TAXONOMY[category];
  if (!def) throw new Error("Unknown error category.");
  const hasSub = Object.prototype.hasOwnProperty.call(
    def.subcategories,
    subcategory,
  );
  if (!hasSub) throw new Error("Unknown subcategory for this category.");

  const taskId = await generateWritingTask(null, [], {
    pinnedGrammar: [subcategory],
    source: "archive",
  });

  revalidatePath("/practice");
  revalidatePath("/progress");
  return taskId;
}

/**
 * One-click writing: generate an archive-driven task (no document) and land
 * straight on the task stage. Powers the "Écrire maintenant" entry.
 */
export async function quickWrite(): Promise<void> {
  await requireFeature("ai");
  await assertAiBudget("generate");
  const taskId = await generateWritingTask(null, [], { source: "archive" });
  revalidatePath("/practice");
  redirect(`/practice?taskId=${taskId}`);
}

/**
 * Generate a writing task anchored to a TCF reading passage — turns the 1500+
 * levelled passages already in the bank into zero-cost writing material.
 * Returns the task id; the (client) caller navigates to the task stage.
 */
export async function writeFromTcfPassage(questionId: string): Promise<string> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfQuestionsInScope(sampleOnly, [questionId]);
  await assertAiBudget("generate");
  const row = await db
    .select({
      passage: tcfQuestions.passage,
      level: tcfQuestions.level,
      testNumber: tcfSets.testNumber,
      free: tcfSets.free,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(eq(tcfQuestions.id, questionId))
    .limit(1)
    .then((r) => r[0] ?? null);
  if (!row?.passage) throw new Error("Question has no text passage");

  const profile = await buildLearnerProfile();
  const targetLemmas = await getProductionGapLemmas();
  const result = await generateTask(
    `TCF lecture · test ${tcfTestLabel(row)}`,
    "news",
    row.passage,
    row.level,
    [],
    { profile, targetLemmas },
  );

  const id = randomUUID();
  await db.insert(writingTasks).values({
    id,
    userId: user.id,
    documentId: null,
    promptEn: result.prompt_en,
    targetWords: result.target_words,
    targetGrammar: result.target_grammar,
    targetLemmas: targetLemmas.length ? targetLemmas : null,
    difficulty: result.difficulty,
    minWordCount: result.min_word_count,
    maxWordCount: result.max_word_count,
  });
  revalidatePath("/practice");
  return id;
}


export async function createSubmission(taskId: string, contentFr: string): Promise<void> {
  const user = await requireFeature("writing");
  // Without AI (a guest) the writing is saved and no feedback is scheduled.
  const withAi = canUse(user.access, "ai") === true;
  if (withAi) await assertAiBudget("generate");
  if (contentFr.length > ESSAY_MAX_CHARS) throw new UserFacingError("ESSAY_TOO_LONG");
  const taskExists = await db
    .select({ id: writingTasks.id })
    .from(writingTasks)
    .where(and(eq(writingTasks.id, taskId), eq(writingTasks.userId, user.id)))
    .limit(1)
    .then((rows) => rows[0] ?? null);
  if (!taskExists) throw new Error("Task not found");

  // Persisted at once as 'pending' so the user never loses their writing and the
  // feedback page can show a "generating" state.
  const id = await saveSubmission({ userId: user.id, taskId, contentFr, withAi });
  if (!withAi) redirect(`/practice/${id}/feedback`);

  // Feedback runs after the response is sent, so submit returns in ~1s instead of
  // blocking on the 20-40s AI call. The feedback page polls until status flips to
  // 'ready' (or renders Retry on 'failed').
  after(() => runFeedback(user.id, id));

  redirect(`/practice/${id}/feedback`);
}

/**
 * Re-run feedback generation for a submission whose first attempt failed
 * (feedbackJson is null) or that the user wants re-graded. Re-entrant: clears
 * any errors from a partial prior run before inserting the fresh set.
 */
export async function regenerateFeedback(
  submissionId: string,
): Promise<{ ok: boolean }> {
  const user = await requireFeature("ai");
  await assertAiBudget("generate");
  const owned = await db
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), eq(submissions.userId, user.id)))
    .limit(1)
    .then((r) => r[0] ?? null);
  if (!owned) return { ok: false };
  const ok = await runFeedback(user.id, submissionId);
  // A re-graded mock exam task may complete its set.
  if (ok) await scoreAttemptContaining(user.id, submissionId);
  return { ok };
}

export async function getWritingTaskWithDocument(id: string) {
  const user = await requireUser();
  const task = await db
    .select()
    .from(writingTasks)
    .where(and(eq(writingTasks.id, id), eq(writingTasks.userId, user.id)))
    .limit(1)
    .then((r) => r[0]);
  if (!task) return null;
  const doc = task.documentId
    ? await db
        .select()
        .from(documents)
        .where(and(eq(documents.id, task.documentId), eq(documents.userId, user.id)))
        .limit(1)
        .then((r) => r[0] ?? null)
    : null;
  return { task, doc };
}

/**
 * What an answer was written for. A TCF task shows the bank's wording (Tâche 3: its title), so it
 * reads the same here, in the bank and on its feedback page; other tasks show their own prompt.
 */
const ANSWERED_PROMPT = sql<string>`coalesce(
  nullif(case when ${tcfWritingTasks.tache} = 3 then ${tcfWritingTasks.title} else ${tcfWritingTasks.promptFr} end, ''),
  ${writingTasks.promptEn}
)`;

export type RecentSubmission = Pick<PastAnswer, "id" | "submittedAt" | "wordCount" | "estimatedLevel" | "feedbackStatus"> & {
  prompt: string;
  tache: number | null;
};

/** `graded: true` keeps essays with AI feedback (for links that promise feedback); `false` keeps the rest. */
export async function listRecentSubmissions(
  limit = 5,
  opts: { graded?: boolean } = {},
): Promise<RecentSubmission[]> {
  const user = await requireUser();
  return db
    .select({
      id: submissions.id,
      prompt: ANSWERED_PROMPT,
      tache: tcfWritingTasks.tache,
      submittedAt: submissions.submittedAt,
      wordCount: submissions.wordCount,
      estimatedLevel: submissions.estimatedLevel,
      feedbackStatus: submissions.feedbackStatus,
    })
    .from(submissions)
    .innerJoin(writingTasks, eq(writingTasks.id, submissions.taskId))
    .leftJoin(tcfWritingTasks, eq(tcfWritingTasks.id, writingTasks.tcfWritingTaskId))
    .where(and(eq(submissions.userId, user.id), opts.graded === undefined ? undefined : opts.graded ? isNotNull(submissions.feedbackJson) : isNull(submissions.feedbackJson)))
    .orderBy(desc(submissions.submittedAt))
    .limit(limit);
}

export type PastAnswer = {
  id: string;
  contentFr: string;
  wordCount: number;
  submittedAt: Date;
  estimatedLevel: string | null;
  feedbackStatus: string;
};

const PAST_ANSWER = {
  id: submissions.id,
  contentFr: submissions.contentFr,
  wordCount: submissions.wordCount,
  submittedAt: submissions.submittedAt,
  estimatedLevel: submissions.estimatedLevel,
  feedbackStatus: submissions.feedbackStatus,
};

const HISTORY_PAGE_SIZE = 30;

/** Every answer the caller has written, newest first, one page at a time. */
export async function listWritingHistory(page = 1): Promise<{
  rows: Array<PastAnswer & { prompt: string; tache: number | null }>;
  total: number;
  pages: number;
}> {
  const user = await requireUser();
  const current = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const [rows, [totals]] = await Promise.all([
    db
      .select({ ...PAST_ANSWER, prompt: ANSWERED_PROMPT, tache: tcfWritingTasks.tache })
      .from(submissions)
      .innerJoin(writingTasks, eq(writingTasks.id, submissions.taskId))
      .leftJoin(tcfWritingTasks, eq(tcfWritingTasks.id, writingTasks.tcfWritingTaskId))
      .where(eq(submissions.userId, user.id))
      .orderBy(desc(submissions.submittedAt), desc(submissions.id))
      .limit(HISTORY_PAGE_SIZE)
      .offset((current - 1) * HISTORY_PAGE_SIZE),
    db.select({ n: count() }).from(submissions).where(eq(submissions.userId, user.id)),
  ]);
  const total = totals?.n ?? 0;
  return { rows, total, pages: Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE)) };
}

/** The caller's earlier answers to one task, newest first: their own task, or a listed TCF bank task (or a set's copy of it). */
export async function listPastAnswers(ref: { taskId: string } | { tcfTaskId: string }): Promise<PastAnswer[]> {
  const user = await requireUser();
  return db
    .select(PAST_ANSWER)
    .from(submissions)
    .innerJoin(writingTasks, eq(writingTasks.id, submissions.taskId))
    .leftJoin(tcfWritingTasks, eq(tcfWritingTasks.id, writingTasks.tcfWritingTaskId))
    .where(and(
      eq(submissions.userId, user.id),
      "taskId" in ref
        ? eq(writingTasks.id, ref.taskId)
        : or(eq(tcfWritingTasks.id, ref.tcfTaskId), eq(tcfWritingTasks.duplicateOfId, ref.tcfTaskId)),
    ))
    .orderBy(desc(submissions.submittedAt));
}

/** The caller's writing tasks, newest first: how a guest opens a sample task without generating one. */
export async function listWritingTasks(
  limit = 4,
): Promise<Array<{ id: string; promptEn: string; minWordCount: number; maxWordCount: number }>> {
  const user = await requireUser();
  return db
    .select({
      id: writingTasks.id,
      promptEn: writingTasks.promptEn,
      minWordCount: writingTasks.minWordCount,
      maxWordCount: writingTasks.maxWordCount,
    })
    .from(writingTasks)
    .where(eq(writingTasks.userId, user.id))
    .orderBy(desc(writingTasks.createdAt))
    .limit(limit);
}

export async function getSubmissionWithFeedback(submissionId: string) {
  const user = await requireUser();
  const submission = await db
    .select()
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), eq(submissions.userId, user.id)))
    .limit(1)
    .then((r) => r[0] ?? null);
  if (!submission) return null;

  const task = await db
    .select()
    .from(writingTasks)
    .where(and(eq(writingTasks.id, submission.taskId), eq(writingTasks.userId, user.id)))
    .limit(1)
    .then((r) => r[0] ?? null);

  const doc =
    task?.documentId
      ? await db
          .select()
          .from(documents)
          .where(and(eq(documents.id, task.documentId), eq(documents.userId, user.id)))
          .limit(1)
          .then((r) => r[0] ?? null)
      : null;

  const errorList = await db
    .select()
    .from(errors)
    .where(and(eq(errors.submissionId, submissionId), eq(errors.userId, user.id)));

  const tcfTask = task?.tcfWritingTaskId
    ? await db
        .select()
        .from(tcfWritingTasks)
        .where(eq(tcfWritingTasks.id, task.tcfWritingTaskId))
        .limit(1)
        .then((r) => r[0] ?? null)
    : null;

  return { submission, task, doc, tcfTask, errors: errorList };
}
