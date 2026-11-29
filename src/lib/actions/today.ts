"use server";

import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  conjugationAttempts,
  errors,
  speakingSessions,
  submissions,
  tcfNotes,
  tcfQuestionAttempts,
  tcfQuestions,
  tcfSets,
  userSettings,
  userVocabulary,
  vocabularyGaps,
  writingTasks,
} from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { guestTcfSampleEnabled, tcfAccessFor, type TcfAccess } from "@/lib/access/tcf-scope";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import { ERROR_TAXONOMY, type ErrorCategory } from "@/lib/taxonomy";
import { getCefrLevel, getStudyGoal, type StudyGoal } from "./settings";
import { quickWrite } from "./tasks";
import { getTcfProgressOverview, getTcfReviewCount } from "./tcf";
import { getNotebookSkillCounts } from "./tcf-notebook";
import {
  addCalendarDays,
  calendarDayDifference,
  startOfLocalWeek,
  zonedDateKey,
  zonedStartOfDay,
} from "@/lib/date/time-zone";
import { recommendActivity, type TodayActivityKey } from "@/lib/today/recommendation";
import { reviewActivity } from "@/lib/today/review-activity";
import { countActiveNotes, countDueNotes } from "@/lib/tcf/notebook/queries";

export type TodayActivity = {
  key: TodayActivityKey;
  title: string;
  detail: string;
  href: string;
  cta: string;
  estimatedMinutes: number;
  done: boolean;
  progress?: { done: number; target: number };
};

export type TodayFocusArea = {
  category: string;
  label: string;
  submissionCount: number;
  lastSeenAt: Date;
  href: string;
};

export type TodayPlan = {
  dateKey: string;
  timeZone: string;
  cefr: CefrLevel;
  goal: StudyGoal & { daysLeft: number | null; examState: "future" | "today" | "past" | null };
  activity: TodayActivity;
  alternatives: TodayActivity[];
  /** Read by the recommendation; the dashboard no longer shows it (Writing does). */
  focusAreas: TodayFocusArea[];
  /** Vocabulary gap cards due now (the dashboard's review split adds the skill counts). */
  dueVocabulary: number;
  /** TCF only. `daysPractised` = local dates with at least one TCF answer. */
  week: { from: Date; tcfAnswers: number; daysPractised: number };
};

/** What only the Today page shows; read separately so choosing an activity does not run it. */
export type DashboardSummary = {
  /** Due now: questions to retry + notebook cards. Vocabulary is `TodayPlan.dueVocabulary`. */
  review: { listening: number; reading: number };
  skillSummary: {
    listening: TcfSkillSummary;
    reading: TcfSkillSummary;
    writingPieces: number;
    speakingSessions: number;
  };
  notebookCardsAdded: number;
};

/** Distinct questions answered out of those in scope; accuracy over each one's latest answer. */
export type TcfSkillSummary = { answered: number; total: number; accuracy: number | null };

const DRILL_TARGET = 10;
const MIN_SAMPLE = 5;
const ACTIVITY_KEYS: TodayActivityKey[] = ["notebook", "tcf-listening", "tcf-reading", "writing", "conjugation"];

function parseFocus(value: string | undefined): { dateKey: string; key: TodayActivityKey } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { dateKey?: unknown; key?: unknown };
    return typeof parsed.dateKey === "string" && ACTIVITY_KEYS.includes(parsed.key as TodayActivityKey)
      ? { dateKey: parsed.dateKey, key: parsed.key as TodayActivityKey }
      : null;
  } catch {
    return null;
  }
}

const NO_TCF_SUMMARY: TcfSkillSummary = { answered: 0, total: 0, accuracy: null };

async function tcfSkillSummary(skill: "listening" | "reading"): Promise<TcfSkillSummary> {
  const { byLevel } = await getTcfProgressOverview(skill);
  const answered = byLevel.reduce((n, level) => n + level.answered, 0);
  const correct = byLevel.reduce((n, level) => n + level.correct, 0);
  return { answered, total: byLevel.reduce((n, level) => n + level.total, 0), accuracy: answered === 0 ? null : Math.round((correct / answered) * 100) };
}

/** The Today page's review split, skill summary and weekly notebook count. Without TCF access the TCF parts read 0. */
export async function getDashboardSummary(): Promise<DashboardSummary> {
  const user = await requireUser();
  const userId = user.id;
  const goal = await getStudyGoal();
  const weekStart = startOfLocalWeek(zonedDateKey(new Date(), goal.timeZone), goal.timeZone);
  const scope: TcfAccess = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const hasTcf = scope !== "none";
  const noNotes = { due: 0, cards: 0 };
  const [listeningRetry, readingRetry, listeningNotes, readingNotes, listening, reading, writingRow, speakingRow, notesAddedRow] = await Promise.all([
    getTcfReviewCount("listening"),
    getTcfReviewCount("reading"),
    hasTcf ? getNotebookSkillCounts("listening") : noNotes,
    hasTcf ? getNotebookSkillCounts("reading") : noNotes,
    hasTcf ? tcfSkillSummary("listening") : NO_TCF_SUMMARY,
    hasTcf ? tcfSkillSummary("reading") : NO_TCF_SUMMARY,
    db.select({ count: sql<number>`count(*)::int` }).from(submissions).where(eq(submissions.userId, userId)).then((rows) => rows[0]),
    db.select({ count: sql<number>`count(*)::int` }).from(speakingSessions).where(eq(speakingSessions.userId, userId)).then((rows) => rows[0]),
    hasTcf
      ? db.select({ count: sql<number>`count(*)::int` }).from(tcfNotes).where(and(eq(tcfNotes.userId, userId), gte(tcfNotes.createdAt, weekStart))).then((rows) => rows[0])
      : { count: 0 },
  ]);
  return {
    review: { listening: listeningRetry + listeningNotes.due, reading: readingRetry + readingNotes.due },
    skillSummary: { listening, reading, writingPieces: Number(writingRow?.count ?? 0), speakingSessions: Number(speakingRow?.count ?? 0) },
    notebookCardsAdded: Number(notesAddedRow?.count ?? 0),
  };
}

/** The three error types seen in the most submissions over the last 30 days, for the Writing page. */
export async function getRecentFocusAreas(): Promise<TodayFocusArea[]> {
  const [user, goal] = await Promise.all([requireUser(), getStudyGoal()]);
  return focusAreasFor(user.id, goal.timeZone);
}

async function focusAreasFor(userId: string, timeZone: string): Promise<TodayFocusArea[]> {
  const now = new Date();
  const recentStart = zonedStartOfDay(addCalendarDays(zonedDateKey(now, timeZone), -29), timeZone);
  const errorRows = await db
    .select({ category: errors.category, subcategory: errors.subcategory, submissionId: errors.submissionId, createdAt: errors.createdAt })
    .from(errors)
    .where(and(eq(errors.userId, userId), gte(errors.createdAt, recentStart), lte(errors.createdAt, now)))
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

export async function getTodayPlan(): Promise<TodayPlan> {
  const user = await requireUser();
  const now = new Date();
  const [cefrRaw, goal] = await Promise.all([getCefrLevel(), getStudyGoal()]);
  const cefr = cefrRaw ?? "A2";
  const dateKey = zonedDateKey(now, goal.timeZone);
  const todayStart = zonedStartOfDay(dateKey, goal.timeZone);
  const tomorrowStart = zonedStartOfDay(addCalendarDays(dateKey, 1), goal.timeZone);
  const weekStart = startOfLocalWeek(dateKey, goal.timeZone);
  const recentStart = zonedStartOfDay(addCalendarDays(dateKey, -29), goal.timeZone);
  const canTcf = canUse(user.access, "tcf") === true;

  const [focusSetting, tcfRows, submissionRows, conjugationRows, dueVocabularyRow, focusAreas, unfinishedWriting, dueNotebook, activeNotebook] = await Promise.all([
    db.select({ value: userSettings.value }).from(userSettings).where(and(eq(userSettings.userId, user.id), eq(userSettings.key, "today_focus"))).limit(1).then((rows) => rows[0] ?? null),
    db
      .select({ questionId: tcfQuestionAttempts.questionId, skill: tcfSets.skill, level: tcfQuestions.level, correct: tcfQuestionAttempts.correct, mode: tcfQuestionAttempts.mode, answeredAt: tcfQuestionAttempts.answeredAt })
      .from(tcfQuestionAttempts)
      .innerJoin(tcfQuestions, eq(tcfQuestionAttempts.questionId, tcfQuestions.id))
      .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
      .where(and(eq(tcfQuestionAttempts.userId, user.id), gte(tcfQuestionAttempts.answeredAt, recentStart), lte(tcfQuestionAttempts.answeredAt, now))),
    db.select({ id: submissions.id, taskId: submissions.taskId, submittedAt: submissions.submittedAt, feedbackStatus: submissions.feedbackStatus }).from(submissions).where(and(eq(submissions.userId, user.id), gte(submissions.submittedAt, weekStart), lte(submissions.submittedAt, now))).orderBy(desc(submissions.submittedAt)),
    db.select({ id: conjugationAttempts.id, answeredAt: conjugationAttempts.answeredAt }).from(conjugationAttempts).where(and(eq(conjugationAttempts.userId, user.id), gte(conjugationAttempts.answeredAt, weekStart), lte(conjugationAttempts.answeredAt, now))),
    db.select({ count: sql<number>`count(*)::int` }).from(vocabularyGaps).innerJoin(userVocabulary, and(eq(vocabularyGaps.userId, userVocabulary.userId), eq(vocabularyGaps.lemma, userVocabulary.lemma))).where(and(eq(vocabularyGaps.userId, user.id), eq(vocabularyGaps.status, "active"), lte(vocabularyGaps.dueAt, now), sql`${userVocabulary.translation} is not null`)).then((rows) => rows[0]),
    focusAreasFor(user.id, goal.timeZone),
    db.select({ id: writingTasks.id, createdAt: writingTasks.createdAt }).from(writingTasks).leftJoin(submissions, and(eq(submissions.taskId, writingTasks.id), eq(submissions.userId, user.id))).where(and(eq(writingTasks.userId, user.id), isNull(submissions.id))).orderBy(desc(writingTasks.createdAt)).limit(1).then((rows) => rows[0] ?? null),
    // The notebook is TCF content: guests and other users without TCF access have none.
    canTcf ? countDueNotes(user.id, now) : 0,
    canTcf ? countActiveNotes(user.id) : 0,
  ]);

  const allowedLevels = new Set<CefrLevel>();
  const cefrIndex = CEFR_LEVELS.indexOf(cefr);
  for (const level of CEFR_LEVELS.slice(Math.max(0, cefrIndex - 1), Math.min(CEFR_LEVELS.length, cefrIndex + 2))) allowedLevels.add(level);
  const groups = new Map<string, { skill: "listening" | "reading"; level: CefrLevel; correct: number; total: number }>();
  for (const row of tcfRows) {
    const level = row.level as CefrLevel;
    if (!allowedLevels.has(level)) continue;
    const key = `${row.skill}:${level}`;
    const group = groups.get(key) ?? { skill: row.skill, level, correct: 0, total: 0 };
    group.total += 1;
    if (row.correct) group.correct += 1;
    groups.set(key, group);
  }
  const scored = [...groups.values()].filter((group) => group.total >= MIN_SAMPLE);
  const weakest = scored.length > 0
    ? scored.reduce((current, next) => current.correct / current.total <= next.correct / next.total ? current : next)
    : null;
  const suggestedSkill: "listening" | "reading" = weakest?.skill ?? (Number(dateKey.slice(-2)) % 2 === 0 ? "listening" : "reading");
  const suggestedLevel = weakest?.level ?? cefr;

  const todayTcf = tcfRows.filter((row) => row.mode === "drill" && row.answeredAt >= todayStart && row.answeredAt < tomorrowStart);
  const countTcf = (skill: "listening" | "reading", level: CefrLevel) => new Set(todayTcf.filter((row) => row.skill === skill && row.level === level).map((row) => row.questionId)).size;
  const todaySubmissions = submissionRows.filter((row) => row.submittedAt >= todayStart && row.submittedAt < tomorrowStart);
  const todayConjugation = conjugationRows.filter((row) => row.answeredAt >= todayStart && row.answeredAt < tomorrowStart).length;
  const dueVocabulary = Number(dueVocabularyRow?.count ?? 0);

  const repeatedConjugationIssue = focusAreas.some((area) => area.submissionCount >= 2 && /conjugation|auxiliary|tense|participle/i.test(area.label));
  const writingDone = todaySubmissions.length > 0;
  const latestSubmission = todaySubmissions[0];
  const tcfWhy = weakest
    ? `${weakest.skill === "listening" ? "Listening" : "Reading"} ${weakest.level} has the lowest recent accuracy among comparable groups (${weakest.total} answers).`
    : `There is not enough comparable drill history yet, so this starts at your ${cefr} practice level.`;

  const tcfActivity = (skill: "listening" | "reading"): TodayActivity => {
    const level = skill === suggestedSkill ? suggestedLevel : cefr;
    const done = countTcf(skill, level);
    return { key: `tcf-${skill}`, title: `TCF ${skill} · ${level} × ${DRILL_TARGET}`, detail: skill === suggestedSkill ? tcfWhy : `A ${cefr} ${skill} drill using the exam question bank.`, href: `/tcf/drill?skill=${skill}&level=${level}`, cta: done > 0 ? "Continue drill" : "Start drill", estimatedMinutes: 12, done: done >= DRILL_TARGET, progress: { done: Math.min(done, DRILL_TARGET), target: DRILL_TARGET } };
  };
  const activities: TodayActivity[] = [
    reviewActivity({ canTcf, dueWords: dueVocabulary, dueNotes: dueNotebook, activeNotes: activeNotebook }),
    tcfActivity("listening"),
    tcfActivity("reading"),
    { key: "writing", title: unfinishedWriting && !writingDone ? "Continue your writing task" : "Write one short response", detail: writingDone ? `Submitted today; feedback is ${latestSubmission.feedbackStatus}.` : unfinishedWriting ? "A saved prompt is ready for your response." : focusAreas.length > 0 ? `Use a fresh prompt to revisit ${focusAreas[0].label.toLowerCase()}.` : "A short response will begin building an evidence-backed writing history.", href: unfinishedWriting && !writingDone ? `/practice?taskId=${unfinishedWriting.id}` : "/practice", cta: writingDone ? "View writing" : unfinishedWriting ? "Continue writing" : "Start writing", estimatedMinutes: 15, done: writingDone },
    { key: "conjugation", title: `Conjugation × ${DRILL_TARGET}`, detail: repeatedConjugationIssue ? "Recent writing shows the same verb-form issue in more than one submission." : "A short deterministic drill keeps high-frequency forms active.", href: "/conjugation", cta: todayConjugation > 0 ? "Continue drill" : "Start drill", estimatedMinutes: 7, done: todayConjugation >= DRILL_TARGET, progress: { done: Math.min(todayConjugation, DRILL_TARGET), target: DRILL_TARGET } },
  ];

  const recommendedKey = recommendActivity({ learningMode: goal.learningMode, dueVocabulary, dueNotebook, repeatedConjugationIssue, wroteToday: writingDone, suggestedTcfSkill: suggestedSkill });
  const savedFocus = parseFocus(focusSetting?.value);
  const activeKey = savedFocus?.dateKey === dateKey ? savedFocus.key : recommendedKey;
  // Guests cannot open TCF drills; never recommend one.
  const available = canTcf ? activities : activities.filter((candidate) => !candidate.key.startsWith("tcf-"));
  const activity = available.find((candidate) => candidate.key === activeKey) ?? available.find((candidate) => candidate.key === recommendedKey) ?? available[0];
  const alternatives = available.filter((candidate) => candidate.key !== activity.key && (!candidate.done || candidate.key === "writing"));

  const daysLeft = goal.examDate ? calendarDayDifference(dateKey, goal.examDate) : null;
  const examState = daysLeft === null ? null : daysLeft < 0 ? "past" : daysLeft === 0 ? "today" : "future";
  const weekTcf = tcfRows.filter((row) => row.answeredAt >= weekStart);

  return {
    dateKey,
    timeZone: goal.timeZone,
    cefr,
    goal: { ...goal, daysLeft, examState },
    activity,
    alternatives,
    focusAreas,
    dueVocabulary,
    week: {
      from: weekStart,
      tcfAnswers: weekTcf.length,
      daysPractised: new Set(weekTcf.map((row) => zonedDateKey(row.answeredAt, goal.timeZone))).size,
    },
  };
}

async function saveFocus(key: TodayActivityKey): Promise<TodayActivity> {
  const user = await requireUser();
  const plan = await getTodayPlan();
  const activity = [plan.activity, ...plan.alternatives].find((candidate) => candidate.key === key);
  if (!activity) throw new Error("Activity is not available");
  await db.insert(userSettings).values({ userId: user.id, key: "today_focus", value: JSON.stringify({ dateKey: plan.dateKey, key }) }).onConflictDoUpdate({ target: [userSettings.userId, userSettings.key], set: { value: JSON.stringify({ dateKey: plan.dateKey, key }), updatedAt: new Date() } });
  revalidatePath("/today");
  return activity;
}

export async function selectTodayActivity(key: TodayActivityKey): Promise<void> {
  await saveFocus(key);
  redirect("/today");
}

export async function startTodayActivity(key: TodayActivityKey): Promise<void> {
  const user = await requireUser();
  const activity = await saveFocus(key);
  // Guests land on /practice, which shows their sample feedback instead of generating a task.
  if (key === "writing" && !activity.done && activity.href === "/practice" && canUse(user.access, "writing") === true) await quickWrite();
  redirect(activity.href);
}
