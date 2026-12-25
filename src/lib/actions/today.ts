"use server";

import { and, count, countDistinct, desc, eq, gte, lte, ne, sql } from "drizzle-orm";
import { unionAll, type PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/lib/db";
import {
  conjugationAttempts,
  errors,
  speakingSessions,
  submissions,
  tcfNoteReviews,
  tcfNotes,
  tcfQuestionAttempts,
  tcfQuestions,
  tcfSets,
  userVocabulary,
  vocabularyGaps,
  vocabularyReviewAttempts,
  writingTasks,
} from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { CLB_TO_CEFR, type CefrLevel } from "@/lib/cefr";
import { ERROR_TAXONOMY, type ErrorCategory } from "@/lib/taxonomy";
import { NOTE_TOPICS, type NoteTopic } from "@/lib/tcf/notebook/topics";
import { reviewSkillForLocator } from "@/lib/tcf/notebook/skill";
import { countDueNotesBySkill } from "@/lib/tcf/notebook/queries";
import { getCefrLevel, getStudyGoal, type StudyGoal } from "./settings";
import { getDueGapCount } from "./vocab-gaps";
import { getLastTcfPractice, getTcfProgressOverview, getTcfReviewCount, type TcfLevel } from "./tcf";
import { countPracticeByDay, type PracticeDay, type PracticeKind } from "@/lib/date/practice-calendar";
import {
  addCalendarDays,
  calendarDayDifference,
  startOfLocalWeek,
  zonedDateKey,
  zonedStartOfDay,
} from "@/lib/date/time-zone";

type TcfSkill = "listening" | "reading";

export type TodayFocusArea = {
  category: string;
  label: string;
  submissionCount: number;
  lastSeenAt: Date;
  href: string;
};

/** One TCF skill's review queue: due now (questions to retry + notebook cards) and done today. */
export type TcfReviewQueue = { retry: number; notes: number; due: number; done: number };

export type TodayReview = {
  /** False when the user has no TCF access: only vocabulary is shown. */
  hasTcf: boolean;
  listening: TcfReviewQueue;
  reading: TcfReviewQueue;
  vocabulary: { due: number; done: number };
};

export type TodayGoal = StudyGoal & {
  cefr: CefrLevel;
  targetCefr: CefrLevel | null;
  daysLeft: number | null;
  examState: "future" | "today" | "past" | null;
};

export type TcfSkillCard = {
  locked: boolean;
  last: { level: TcfLevel; at: Date } | null;
  /** The first level with questions in scope; null when none. */
  startLevel: TcfLevel | null;
  tried: number;
  total: number;
};

export type TodaySkills = {
  listening: TcfSkillCard;
  reading: TcfSkillCard;
  writing: { locked: boolean; aiLocked: boolean; last: { at: Date; prompt: string } | null; pieces: number };
  speaking: { locked: boolean; aiLocked: boolean; last: { at: Date; mode: "script_practice" | "simulation" | "chat_practice" } | null; sessions: number };
};

export type TodayOverview = {
  dateKey: string;
  timeZone: string;
  goal: TodayGoal;
  review: TodayReview;
  skills: TodaySkills;
};

export type WeekRecord = {
  /** First and last local dates of the week, as YYYY-MM-DD. */
  fromKey: string;
  toKey: string;
  timeZone: string;
  daysPractised: number;
  words: { count: number; items: { lemma: string; gloss: string | null }[] };
  notes: { count: number; items: { id: string; topic: string; point: string }[] };
  gotIt: { words: { count: number; lemmas: string[] }; notes: number; questions: number };
  wrote: { pieces: number; topError: { label: string; count: number } | null };
  spoke: { sessions: number };
};

export type PracticeHistory = {
  /** Today's local date; later days in the last week are still to come. */
  todayKey: string;
  /** Whole local weeks, Monday first, oldest first. */
  days: PracticeDay[];
};

const HISTORY_WEEKS = 12;
const LEVELS: TcfLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
const WORD_PREVIEW = 6;
const NOTE_PREVIEW = 3;
const MASTERED_PREVIEW = 4;

const NOTE_KIND_LABELS = { vocabulary: "Vocabulary", grammar: "Grammar", hearing: "Hearing", comprehension: "Comprehension" } as const;

function examStateOf(daysLeft: number | null): TodayGoal["examState"] {
  if (daysLeft === null) return null;
  return daysLeft < 0 ? "past" : daysLeft === 0 ? "today" : "future";
}

/** The first meaning of a stored translation ("file, folder; case" → "file"). */
function shortGloss(translation: string | null): string | null {
  const first = translation?.split(/[;,/]/)[0]?.trim();
  return first ? first : null;
}

async function tcfSkillCard(skill: TcfSkill, hasTcf: boolean): Promise<TcfSkillCard> {
  if (!hasTcf) return { locked: true, last: null, startLevel: null, tried: 0, total: 0 };
  const [{ byLevel }, last] = await Promise.all([getTcfProgressOverview(skill), getLastTcfPractice(skill)]);
  return {
    locked: false,
    last: last ? { level: last.level, at: last.answeredAt } : null,
    startLevel: LEVELS.find((level) => (byLevel.find((entry) => entry.level === level)?.total ?? 0) > 0) ?? null,
    tried: byLevel.reduce((n, entry) => n + entry.answered, 0),
    total: byLevel.reduce((n, entry) => n + entry.total, 0),
  };
}

/** Today's review goal, exam goal and the four skill cards. Nothing here calls paid AI. */
export async function getTodayOverview(): Promise<TodayOverview> {
  const user = await requireUser();
  const now = new Date();
  const [goalBase, cefrRaw] = await Promise.all([getStudyGoal(), getCefrLevel()]);
  const dateKey = zonedDateKey(now, goalBase.timeZone);
  const todayStart = zonedStartOfDay(dateKey, goalBase.timeZone);
  const hasTcf = tcfAccessFor(user.access, guestTcfSampleEnabled()) !== "none";
  const canWrite = canUse(user.access, "writing") === true;
  const canSpeak = canUse(user.access, "speaking") === true;
  const aiLocked = canUse(user.access, "ai") !== true;

  const [
    listeningRetry,
    readingRetry,
    dueNotes,
    dueWords,
    tcfDoneRows,
    noteDoneRows,
    wordsDoneRow,
    listening,
    reading,
    lastPiece,
    piecesRow,
    lastSession,
    sessionsRow,
  ] = await Promise.all([
    getTcfReviewCount("listening"),
    getTcfReviewCount("reading"),
    hasTcf ? countDueNotesBySkill(user.id, now) : { listening: 0, reading: 0, unsorted: 0 },
    getDueGapCount(),
    hasTcf
      ? db
          .selectDistinct({ skill: tcfSets.skill, questionId: tcfQuestionAttempts.questionId })
          .from(tcfQuestionAttempts)
          .innerJoin(tcfQuestions, eq(tcfQuestionAttempts.questionId, tcfQuestions.id))
          .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
          .where(and(eq(tcfQuestionAttempts.userId, user.id), eq(tcfQuestionAttempts.mode, "review"), gte(tcfQuestionAttempts.answeredAt, todayStart)))
      : [],
    hasTcf
      ? db
          .selectDistinct({ noteId: tcfNoteReviews.noteId, locator: tcfNotes.sourceLocator })
          .from(tcfNoteReviews)
          .innerJoin(tcfNotes, eq(tcfNoteReviews.noteId, tcfNotes.id))
          .where(and(eq(tcfNoteReviews.userId, user.id), gte(tcfNoteReviews.createdAt, todayStart)))
      : [],
    db
      .select({ n: countDistinct(vocabularyReviewAttempts.gapId) })
      .from(vocabularyReviewAttempts)
      .where(and(eq(vocabularyReviewAttempts.userId, user.id), gte(vocabularyReviewAttempts.answeredAt, todayStart)))
      .then((rows) => rows[0]),
    tcfSkillCard("listening", hasTcf),
    tcfSkillCard("reading", hasTcf),
    db
      .select({ at: submissions.submittedAt, prompt: writingTasks.promptEn })
      .from(submissions)
      .innerJoin(writingTasks, eq(submissions.taskId, writingTasks.id))
      .where(eq(submissions.userId, user.id))
      .orderBy(desc(submissions.submittedAt))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    db.select({ n: count() }).from(submissions).where(eq(submissions.userId, user.id)).then((rows) => rows[0]),
    db
      .select({ at: speakingSessions.startedAt, mode: speakingSessions.mode })
      .from(speakingSessions)
      .where(eq(speakingSessions.userId, user.id))
      .orderBy(desc(speakingSessions.startedAt))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    db.select({ n: count() }).from(speakingSessions).where(eq(speakingSessions.userId, user.id)).then((rows) => rows[0]),
  ]);

  const tcfDone = { listening: 0, reading: 0 };
  for (const row of tcfDoneRows) tcfDone[row.skill] += 1;
  const notesDone = { listening: 0, reading: 0 };
  for (const row of noteDoneRows) notesDone[reviewSkillForLocator(row.locator)] += 1;
  // Cards whose locator names neither skill are reviewed under Listening, as on /review.
  const notesDue = { listening: dueNotes.listening + dueNotes.unsorted, reading: dueNotes.reading };
  const queue = (skill: TcfSkill, retry: number): TcfReviewQueue => ({
    retry,
    notes: notesDue[skill],
    due: retry + notesDue[skill],
    done: tcfDone[skill] + notesDone[skill],
  });

  const daysLeft = goalBase.examDate ? calendarDayDifference(dateKey, goalBase.examDate) : null;
  return {
    dateKey,
    timeZone: goalBase.timeZone,
    goal: {
      ...goalBase,
      cefr: cefrRaw ?? "A2",
      targetCefr: goalBase.targetClb !== null ? (CLB_TO_CEFR[goalBase.targetClb] ?? null) : null,
      daysLeft,
      examState: examStateOf(daysLeft),
    },
    review: {
      hasTcf,
      listening: queue("listening", listeningRetry),
      reading: queue("reading", readingRetry),
      vocabulary: { due: dueWords, done: Number(wordsDoneRow?.n ?? 0) },
    },
    skills: {
      listening,
      reading,
      writing: { locked: !canWrite, aiLocked, last: lastPiece, pieces: Number(piecesRow?.n ?? 0) },
      speaking: { locked: !canSpeak, aiLocked, last: lastSession, sessions: Number(sessionsRow?.n ?? 0) },
    },
  };
}

/** When the learner practised, one row per answer, card, piece or session. */
async function listPracticeTimes(userId: string, from: Date, to: Date): Promise<{ kind: PracticeKind; at: Date }[]> {
  const kind = (value: PracticeKind) => sql<PracticeKind>`${sql.raw(`'${value}'`)}`.as("kind");
  const at = (column: PgColumn) => sql<Date>`${column}`.mapWith(tcfQuestionAttempts.answeredAt).as("at");
  const inRange = (owner: PgColumn, column: PgColumn) => and(eq(owner, userId), gte(column, from), lte(column, to));
  return unionAll(
    db.select({ kind: kind("question"), at: at(tcfQuestionAttempts.answeredAt) }).from(tcfQuestionAttempts).where(inRange(tcfQuestionAttempts.userId, tcfQuestionAttempts.answeredAt)),
    db.select({ kind: kind("note"), at: at(tcfNoteReviews.createdAt) }).from(tcfNoteReviews).where(inRange(tcfNoteReviews.userId, tcfNoteReviews.createdAt)),
    db.select({ kind: kind("word"), at: at(vocabularyReviewAttempts.answeredAt) }).from(vocabularyReviewAttempts).where(inRange(vocabularyReviewAttempts.userId, vocabularyReviewAttempts.answeredAt)),
    // submitted_at is a naive UTC timestamp; the other columns carry a zone.
    db.select({ kind: kind("writing"), at: sql<Date>`${submissions.submittedAt} at time zone 'UTC'`.mapWith(tcfQuestionAttempts.answeredAt).as("at") }).from(submissions).where(inRange(submissions.userId, submissions.submittedAt)),
    db.select({ kind: kind("speaking"), at: at(speakingSessions.startedAt) }).from(speakingSessions).where(inRange(speakingSessions.userId, speakingSessions.startedAt)),
    db.select({ kind: kind("conjugation"), at: at(conjugationAttempts.answeredAt) }).from(conjugationAttempts).where(inRange(conjugationAttempts.userId, conjugationAttempts.answeredAt)),
  );
}

/** Practice per local day over the last 12 weeks, this one included, for the Today heatmap. */
export async function getPracticeHistory(): Promise<PracticeHistory> {
  const [user, { timeZone }] = await Promise.all([requireUser(), getStudyGoal()]);
  const now = new Date();
  const todayKey = zonedDateKey(now, timeZone);
  const fromKey = addCalendarDays(zonedDateKey(startOfLocalWeek(todayKey, timeZone), timeZone), -7 * (HISTORY_WEEKS - 1));
  const rows = await listPracticeTimes(user.id, zonedStartOfDay(fromKey, timeZone), now);
  return { todayKey, days: countPracticeByDay(rows, fromKey, HISTORY_WEEKS * 7, timeZone) };
}

/** What the learner met and fixed this local week (Monday on), for the Today learning record. */
export async function getWeekRecord(): Promise<WeekRecord> {
  const user = await requireUser();
  const now = new Date();
  const goal = await getStudyGoal();
  const dateKey = zonedDateKey(now, goal.timeZone);
  const weekStart = startOfLocalWeek(dateKey, goal.timeZone);
  const fromKey = zonedDateKey(weekStart, goal.timeZone);
  const hasTcf = tcfAccessFor(user.access, guestTcfSampleEnabled()) !== "none";
  const since = (column: Parameters<typeof gte>[0]) => and(gte(column, weekStart), lte(column, now));

  const [
    wordRows,
    wordCountRow,
    noteRows,
    noteCountRow,
    masteredWordRows,
    masteredNotesRow,
    fixedQuestionsRow,
    piecesRow,
    topErrorRow,
    sessionsRow,
    activity,
  ] = await Promise.all([
    db
      .select({ lemma: userVocabulary.lemma, translation: userVocabulary.translation })
      .from(userVocabulary)
      .where(and(eq(userVocabulary.userId, user.id), since(userVocabulary.lookedUpAt)))
      .orderBy(desc(userVocabulary.lookedUpAt))
      .limit(WORD_PREVIEW),
    db.select({ n: count() }).from(userVocabulary).where(and(eq(userVocabulary.userId, user.id), since(userVocabulary.lookedUpAt))).then((rows) => rows[0]),
    hasTcf
      ? db
          .select({ id: tcfNotes.id, kind: tcfNotes.kind, topic: tcfNotes.topic, point: tcfNotes.point })
          .from(tcfNotes)
          .where(and(eq(tcfNotes.userId, user.id), ne(tcfNotes.kind, "vocabulary"), ne(tcfNotes.status, "dismissed"), since(tcfNotes.createdAt)))
          .orderBy(desc(tcfNotes.createdAt))
          .limit(NOTE_PREVIEW)
      : [],
    hasTcf
      ? db
          .select({ n: count() })
          .from(tcfNotes)
          .where(and(eq(tcfNotes.userId, user.id), ne(tcfNotes.kind, "vocabulary"), ne(tcfNotes.status, "dismissed"), since(tcfNotes.createdAt)))
          .then((rows) => rows[0])
      : { n: 0 },
    db
      .selectDistinct({ lemma: vocabularyGaps.lemma })
      .from(vocabularyReviewAttempts)
      .innerJoin(vocabularyGaps, eq(vocabularyReviewAttempts.gapId, vocabularyGaps.id))
      .where(and(eq(vocabularyReviewAttempts.userId, user.id), eq(vocabularyReviewAttempts.statusAfter, "mastered"), since(vocabularyReviewAttempts.answeredAt))),
    hasTcf
      ? db
          .select({ n: count() })
          .from(tcfNotes)
          .where(and(eq(tcfNotes.userId, user.id), eq(tcfNotes.status, "mastered"), since(tcfNotes.lastReviewedAt)))
          .then((rows) => rows[0])
      : { n: 0 },
    hasTcf
      ? db
          .select({ n: countDistinct(tcfQuestionAttempts.questionId) })
          .from(tcfQuestionAttempts)
          .where(and(eq(tcfQuestionAttempts.userId, user.id), eq(tcfQuestionAttempts.mode, "review"), eq(tcfQuestionAttempts.correct, true), since(tcfQuestionAttempts.answeredAt)))
          .then((rows) => rows[0])
      : { n: 0 },
    db.select({ n: count() }).from(submissions).where(and(eq(submissions.userId, user.id), since(submissions.submittedAt))).then((rows) => rows[0]),
    db
      .select({ category: errors.category, subcategory: errors.subcategory, n: count() })
      .from(errors)
      .innerJoin(submissions, eq(errors.submissionId, submissions.id))
      .where(and(eq(errors.userId, user.id), since(submissions.submittedAt)))
      .groupBy(errors.category, errors.subcategory)
      .orderBy(desc(count()))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    db.select({ n: count() }).from(speakingSessions).where(and(eq(speakingSessions.userId, user.id), since(speakingSessions.startedAt))).then((rows) => rows[0]),
    listPracticeTimes(user.id, weekStart, now),
  ]);

  const days = new Set(activity.map((row) => zonedDateKey(row.at, goal.timeZone)));
  const topErrorLabel = topErrorRow
    ? ((ERROR_TAXONOMY[topErrorRow.category as ErrorCategory]?.subcategories as Record<string, string> | undefined)?.[topErrorRow.subcategory] ?? topErrorRow.subcategory)
    : null;

  return {
    fromKey,
    toKey: addCalendarDays(fromKey, 6),
    timeZone: goal.timeZone,
    daysPractised: days.size,
    words: { count: Number(wordCountRow?.n ?? 0), items: wordRows.map((row) => ({ lemma: row.lemma, gloss: shortGloss(row.translation) })) },
    notes: {
      count: Number(noteCountRow?.n ?? 0),
      items: noteRows.map((row) => ({
        id: row.id,
        topic: row.topic && row.topic in NOTE_TOPICS ? NOTE_TOPICS[row.topic as NoteTopic].label : NOTE_KIND_LABELS[row.kind],
        point: row.point,
      })),
    },
    gotIt: {
      words: { count: masteredWordRows.length, lemmas: masteredWordRows.slice(0, MASTERED_PREVIEW).map((row) => row.lemma) },
      notes: Number(masteredNotesRow?.n ?? 0),
      questions: Number(fixedQuestionsRow?.n ?? 0),
    },
    wrote: { pieces: Number(piecesRow?.n ?? 0), topError: topErrorRow && topErrorLabel ? { label: topErrorLabel, count: Number(topErrorRow.n) } : null },
    spoke: { sessions: Number(sessionsRow?.n ?? 0) },
  };
}

/** The three error types seen in the most submissions over the last 30 days, for the Writing page. */
export async function getRecentFocusAreas(): Promise<TodayFocusArea[]> {
  const [user, goal] = await Promise.all([requireUser(), getStudyGoal()]);
  const now = new Date();
  const recentStart = zonedStartOfDay(addCalendarDays(zonedDateKey(now, goal.timeZone), -29), goal.timeZone);
  const errorRows = await db
    .select({ category: errors.category, subcategory: errors.subcategory, submissionId: errors.submissionId, createdAt: errors.createdAt })
    .from(errors)
    .where(and(eq(errors.userId, user.id), gte(errors.createdAt, recentStart), lte(errors.createdAt, now)))
    .orderBy(desc(errors.createdAt));
  const focusGroups = new Map<string, { category: string; subcategory: string; submissions: Set<string>; lastSeenAt: Date }>();
  for (const row of errorRows) {
    const key = `${row.category}:${row.subcategory}`;
    const group = focusGroups.get(key) ?? { category: row.category, subcategory: row.subcategory, submissions: new Set(), lastSeenAt: row.createdAt };
    group.submissions.add(row.submissionId);
    if (row.createdAt > group.lastSeenAt) group.lastSeenAt = row.createdAt;
    focusGroups.set(key, group);
  }
  return [...focusGroups.values()]
    .sort((a, b) => b.submissions.size - a.submissions.size || b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
    .slice(0, 3)
    .map((group) => ({
      category: group.category,
      label: (ERROR_TAXONOMY[group.category as ErrorCategory]?.subcategories as Record<string, string> | undefined)?.[group.subcategory] ?? group.subcategory,
      submissionCount: group.submissions.size,
      lastSeenAt: group.lastSeenAt,
      href: `/progress?category=${encodeURIComponent(group.category)}&subcategory=${encodeURIComponent(group.subcategory)}`,
    }));
}

