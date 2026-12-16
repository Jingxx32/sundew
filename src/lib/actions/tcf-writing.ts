"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  submissions,
  tcfWritingAttempts,
  tcfWritingScenarios,
  tcfWritingSets,
  tcfWritingTasks,
  writingTasks,
  type TcfWritingTask,
  type WritingTranslation,
} from "@/lib/db/schema";
import type { ExamReview } from "@/lib/ai/feedback";
import { AuthenticationError } from "@/lib/auth/session";
import { requireTcfPractice } from "@/lib/access/tcf-guard";
import { isSetInScope } from "@/lib/access/tcf-scope";
import { requireFeature } from "@/lib/access/guard";
import { canUse } from "@/lib/access/features";
import { assertAiBudget, hasAiBudget } from "@/lib/access/ai-guard";
import { UserFacingError } from "@/lib/user-error";
import { ESSAY_MAX_CHARS } from "@/lib/writing/essay-limit";
import { runFeedback, saveSubmission } from "@/lib/writing/feedback-runner";
import { ensureWritingTask } from "@/lib/tcf-writing/writing-task";
import { maybeScoreAttempt } from "@/lib/tcf-writing/scoring";
import { isTache, type Tache } from "@/lib/tcf-writing/constants";
import { examAiCalls } from "@/lib/tcf-writing/attempt-state";

export type AttemptStatus = "in_progress" | "grading" | "scoring" | "done" | "failed";

export type WritingTaskText = {
  id: string;
  tache: Tache;
  promptFr: string;
  title: string | null;
  document1: string | null;
  document2: string | null;
  translationEn: WritingTranslation | null;
  lastSeen: string;
  timesSeen: number;
};

/** A practice scenario and its in-scope tasks (rewordings), most often seen first. */
export type WritingScenario = {
  id: string;
  category: string;
  tag: string;
  /** Tâche 1 only. */
  register: string | null;
  format: string | null;
  title: string;
  /** Distinct months any of its tasks appeared in. */
  timesSeen: number;
  lastSeen: string;
  /** Any of its tasks answered. */
  done: boolean;
  tasks: Array<{ id: string; done: boolean }>;
};

/* Helpers sit above the first export: the guard test reads each export's body up to the next. */

/** Past this, a run still grading has lost its background job (it takes about a minute). */
const GRADING_STALE_MS = 5 * 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const toText = (task: TcfWritingTask): WritingTaskText => ({
  id: task.id,
  tache: task.tache as Tache,
  promptFr: task.promptFr,
  title: task.title,
  document1: task.document1,
  document2: task.document2,
  translationEn: task.translationEn ?? null,
  lastSeen: task.lastSeen,
  timesSeen: task.timesSeen,
});

/** Task ids a sample-only caller may open (the tasks of free sets); null = every task. */
async function scopedTaskIds(sampleOnly: boolean): Promise<Set<string> | null> {
  if (!sampleOnly) return null;
  const sets = await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.free, true));
  return new Set(sets.flatMap((set) => [set.task1Id, set.task2Id, set.task3Id]));
}

/** Bank tasks the user has answered at least once. */
async function doneTaskIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ id: writingTasks.tcfWritingTaskId })
    .from(submissions)
    .innerJoin(writingTasks, eq(submissions.taskId, writingTasks.id))
    .where(and(eq(submissions.userId, userId), isNotNull(writingTasks.tcfWritingTaskId)));
  return new Set(rows.map((row) => row.id!));
}

/** Newest first, then most often seen: the order of the bank and of Quick start. */
const BANK_ORDER = [desc(tcfWritingTasks.lastSeen), desc(tcfWritingTasks.timesSeen), asc(tcfWritingTasks.id)];

async function taskInScope(id: string, sampleOnly: boolean): Promise<TcfWritingTask | null> {
  if (!UUID.test(id)) return null;
  const [task] = await db.select().from(tcfWritingTasks).where(eq(tcfWritingTasks.id, id));
  if (!task) return null;
  const allowed = await scopedTaskIds(sampleOnly);
  return !allowed || allowed.has(task.id) ? task : null;
}

/** Scenarios of the given tasks, most often seen first; scenarios with no task are left out. */
function groupScenarios(
  scenarios: Array<typeof tcfWritingScenarios.$inferSelect>,
  tasks: Array<{ id: string; scenarioId: string | null; monthsSeen: string[]; timesSeen: number; lastSeen: string }>,
  done: Set<string>,
): WritingScenario[] {
  const tasksOf = new Map<string, typeof tasks>();
  for (const task of tasks) if (task.scenarioId) tasksOf.set(task.scenarioId, [...(tasksOf.get(task.scenarioId) ?? []), task]);
  return scenarios
    .filter((scenario) => tasksOf.has(scenario.id))
    .map((scenario) => {
      const own = tasksOf
        .get(scenario.id)!
        .sort((a, b) => b.timesSeen - a.timesSeen || b.lastSeen.localeCompare(a.lastSeen) || a.id.localeCompare(b.id));
      const months = new Set(own.flatMap((task) => task.monthsSeen));
      return {
        id: scenario.id,
        category: scenario.category,
        tag: scenario.tag,
        register: scenario.register,
        format: scenario.format,
        title: scenario.title,
        timesSeen: months.size,
        lastSeen: [...months].sort().at(-1) ?? own[0].lastSeen,
        done: own.some((task) => done.has(task.id)),
        tasks: own.map((task) => ({ id: task.id, done: done.has(task.id) })),
      };
    })
    .sort((a, b) => b.timesSeen - a.timesSeen || b.lastSeen.localeCompare(a.lastSeen) || a.id.localeCompare(b.id));
}

async function ownAttempt(userId: string, attemptId: string) {
  if (!UUID.test(attemptId)) return null;
  const [attempt] = await db
    .select()
    .from(tcfWritingAttempts)
    .where(and(eq(tcfWritingAttempts.id, attemptId), eq(tcfWritingAttempts.userId, userId)));
  return attempt ?? null;
}

/** A set's three tasks in Tâche order. */
async function setTasks(set: { task1Id: string; task2Id: string; task3Id: string }): Promise<[TcfWritingTask, TcfWritingTask, TcfWritingTask]> {
  const ids = [set.task1Id, set.task2Id, set.task3Id];
  const rows = await db.select().from(tcfWritingTasks).where(inArray(tcfWritingTasks.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)!) as [TcfWritingTask, TcfWritingTask, TcfWritingTask];
}

function revalidateWriting() {
  revalidatePath("/practice");
  revalidatePath("/practice/exams");
  revalidatePath("/tcf/writing/bank");
}

/* ------------------------------------------------------------------ */

export async function getWritingHome(): Promise<{
  taches: Array<{ tache: Tache; total: number; done: number }>;
  quickStart: { tache: Tache; taskId: string } | null;
  setsTotal: number;
  setsCompleted: number;
  newestMonth: string | null;
  lastResult: { attemptId: string; score: number; nclc: number | null; month: string; number: number; finishedAt: Date } | null;
}> {
  const { user, sampleOnly } = await requireTcfPractice();
  const allowed = await scopedTaskIds(sampleOnly);
  const done = await doneTaskIds(user.id);
  const tasks = (await db
    .select({ id: tcfWritingTasks.id, tache: tcfWritingTasks.tache })
    .from(tcfWritingTasks)
    .orderBy(...BANK_ORDER)).filter((task) => !allowed || allowed.has(task.id));

  const taches = ([1, 2, 3] as const).map((tache) => {
    const ofTache = tasks.filter((task) => task.tache === tache);
    return { tache, total: ofTache.length, done: ofTache.filter((task) => done.has(task.id)).length };
  });

  // Continue the Tâche practised last; Tâche 1 before any practice.
  const [latest] = await db
    .select({ tache: tcfWritingTasks.tache })
    .from(submissions)
    .innerJoin(writingTasks, eq(submissions.taskId, writingTasks.id))
    .innerJoin(tcfWritingTasks, eq(writingTasks.tcfWritingTaskId, tcfWritingTasks.id))
    .where(eq(submissions.userId, user.id))
    .orderBy(desc(submissions.submittedAt))
    .limit(1);
  const tache = latest && isTache(latest.tache) ? latest.tache : 1;
  const next = tasks.find((task) => task.tache === tache && !done.has(task.id));
  const quickStart = next ? { tache, taskId: next.id } : null;

  const sets = (await db.select().from(tcfWritingSets)).filter((set) => !sampleOnly || set.free);
  const setIds = new Set(sets.map((set) => set.id));
  const attempts = await db
    .select()
    .from(tcfWritingAttempts)
    .where(and(eq(tcfWritingAttempts.userId, user.id), eq(tcfWritingAttempts.status, "done")))
    .orderBy(desc(tcfWritingAttempts.finishedAt));
  const setsCompleted = new Set(attempts.filter((a) => a.setId && setIds.has(a.setId)).map((a) => a.setId)).size;
  const newestMonth = sets.reduce<string | null>((max, set) => (!max || set.month > max ? set.month : max), null);

  const scored = attempts.find((a) => a.score !== null && a.setId && a.finishedAt);
  const scoredSet = scored && sets.find((set) => set.id === scored.setId);
  const lastResult =
    scored && scoredSet
      ? { attemptId: scored.id, score: scored.score!, nclc: scored.nclc, month: scoredSet.month, number: scoredSet.number, finishedAt: scored.finishedAt! }
      : null;

  return { taches, quickStart, setsTotal: sets.length, setsCompleted, newestMonth, lastResult };
}

export async function listWritingBank(tache: Tache): Promise<Array<{ id: string; lastSeen: string; timesSeen: number; done: boolean }>> {
  const { user, sampleOnly } = await requireTcfPractice();
  if (!isTache(tache)) return [];
  const allowed = await scopedTaskIds(sampleOnly);
  const done = await doneTaskIds(user.id);
  const rows = await db
    .select({ id: tcfWritingTasks.id, lastSeen: tcfWritingTasks.lastSeen, timesSeen: tcfWritingTasks.timesSeen })
    .from(tcfWritingTasks)
    .where(eq(tcfWritingTasks.tache, tache))
    .orderBy(...BANK_ORDER);
  return rows.filter((row) => !allowed || allowed.has(row.id)).map((row) => ({ ...row, done: done.has(row.id) }));
}

/** One Tâche's practice scenarios in scope, and how many in-scope tasks have none yet. */
export async function listWritingScenarios(tache: Tache): Promise<{ scenarios: WritingScenario[]; untagged: number }> {
  const { user, sampleOnly } = await requireTcfPractice();
  if (!isTache(tache)) return { scenarios: [], untagged: 0 };
  const allowed = await scopedTaskIds(sampleOnly);
  const done = await doneTaskIds(user.id);
  const tasks = (
    await db
      .select({
        id: tcfWritingTasks.id,
        scenarioId: tcfWritingTasks.scenarioId,
        monthsSeen: tcfWritingTasks.monthsSeen,
        timesSeen: tcfWritingTasks.timesSeen,
        lastSeen: tcfWritingTasks.lastSeen,
      })
      .from(tcfWritingTasks)
      .where(eq(tcfWritingTasks.tache, tache))
  ).filter((task) => !allowed || allowed.has(task.id));
  const scenarios = await db.select().from(tcfWritingScenarios).where(eq(tcfWritingScenarios.tache, tache));
  return { scenarios: groupScenarios(scenarios, tasks, done), untagged: tasks.filter((task) => !task.scenarioId).length };
}

export async function getWritingTask(id: string): Promise<WritingTaskText | null> {
  const { sampleOnly } = await requireTcfPractice();
  const task = await taskInScope(id, sampleOnly);
  return task ? toText(task) : null;
}

export async function submitWritingBankTask(tcfTaskId: string, contentFr: string): Promise<void> {
  const { user, sampleOnly } = await requireTcfPractice();
  await requireFeature("writing");
  // Without AI (a guest) the writing is saved and no feedback is scheduled.
  const withAi = canUse(user.access, "ai") === true;
  if (withAi) await assertAiBudget("generate");
  if (contentFr.length > ESSAY_MAX_CHARS) throw new UserFacingError("ESSAY_TOO_LONG");
  const task = await taskInScope(tcfTaskId, sampleOnly);
  if (!task) throw new AuthenticationError("FEATURE_LOCKED");

  const taskId = await ensureWritingTask(user.id, task);
  const id = await saveSubmission({ userId: user.id, taskId, contentFr, withAi });
  if (withAi) after(() => runFeedback(user.id, id));
  revalidateWriting();
  redirect(`/practice/${id}/feedback`);
}

export async function listWritingSets(): Promise<
  Array<{
    id: string;
    month: string;
    number: number;
    free: boolean;
    locked: boolean;
    latest: { attemptId: string; status: AttemptStatus; score: number | null; nclc: number | null } | null;
    best: { score: number; nclc: number | null } | null;
  }>
> {
  const { user, sampleOnly } = await requireTcfPractice();
  const scope = sampleOnly ? "sample" : "full";
  const sets = await db.select().from(tcfWritingSets).orderBy(desc(tcfWritingSets.month), asc(tcfWritingSets.number));
  const attempts = await db
    .select()
    .from(tcfWritingAttempts)
    .where(eq(tcfWritingAttempts.userId, user.id))
    .orderBy(desc(tcfWritingAttempts.startedAt));

  return sets.map((set) => {
    const mine = attempts.filter((a) => a.setId === set.id);
    const latest = mine[0];
    const best = mine
      .filter((a) => a.status === "done" && a.score !== null)
      .reduce<(typeof mine)[number] | null>((top, a) => (!top || a.score! > top.score! ? a : top), null);
    return {
      id: set.id,
      month: set.month,
      number: set.number,
      free: set.free,
      locked: !isSetInScope(scope, set),
      latest: latest ? { attemptId: latest.id, status: latest.status as AttemptStatus, score: latest.score, nclc: latest.nclc } : null,
      best: best ? { score: best.score!, nclc: best.nclc } : null,
    };
  });
}

export async function startWritingExam(setId: string): Promise<string> {
  const { user, sampleOnly } = await requireTcfPractice();
  if (!UUID.test(setId)) throw new AuthenticationError("FEATURE_LOCKED");
  const [set] = await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.id, setId));
  if (!set || !isSetInScope(sampleOnly ? "sample" : "full", set)) throw new AuthenticationError("FEATURE_LOCKED");

  const [open] = await db
    .select({ id: tcfWritingAttempts.id })
    .from(tcfWritingAttempts)
    .where(and(eq(tcfWritingAttempts.userId, user.id), eq(tcfWritingAttempts.setId, setId), eq(tcfWritingAttempts.status, "in_progress")))
    .limit(1);
  if (open) return open.id;

  // A second tab starting the same set at once hits the open-run index: share the first run.
  const [created] = await db
    .insert(tcfWritingAttempts)
    .values({ userId: user.id, setId })
    .onConflictDoNothing()
    .returning({ id: tcfWritingAttempts.id });
  if (!created) return startWritingExam(setId);
  revalidateWriting();
  return created.id;
}

export async function getWritingExam(attemptId: string): Promise<{
  attemptId: string;
  status: AttemptStatus;
  startedAt: Date;
  set: { id: string; month: string; number: number };
  tasks: [WritingTaskText, WritingTaskText, WritingTaskText];
} | null> {
  const { user, sampleOnly } = await requireTcfPractice();
  const attempt = await ownAttempt(user.id, attemptId);
  if (!attempt?.setId) return null;
  const [set] = await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.id, attempt.setId));
  if (!set || !isSetInScope(sampleOnly ? "sample" : "full", set)) return null;
  const tasks = await setTasks(set);
  return {
    attemptId: attempt.id,
    status: attempt.status as AttemptStatus,
    startedAt: attempt.startedAt,
    set: { id: set.id, month: set.month, number: set.number },
    tasks: tasks.map(toText) as [WritingTaskText, WritingTaskText, WritingTaskText],
  };
}

export async function handInWritingExam(attemptId: string, texts: [string, string, string]): Promise<void> {
  const { user, sampleOnly } = await requireTcfPractice();
  await requireFeature("writing");
  if (!Array.isArray(texts) || texts.length !== 3 || texts.some((text) => typeof text !== "string")) throw new Error("Expected three texts");
  if (texts.some((text) => text.length > ESSAY_MAX_CHARS)) throw new UserFacingError("ESSAY_TOO_LONG");
  const attempt = await ownAttempt(user.id, attemptId);
  if (!attempt?.setId) throw new AuthenticationError("FEATURE_LOCKED");
  const [set] = await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.id, attempt.setId));
  if (!set || !isSetInScope(sampleOnly ? "sample" : "full", set)) throw new AuthenticationError("FEATURE_LOCKED");

  const withAi = canUse(user.access, "ai") === true;
  // A review per answered task plus the set score: never start grading that cannot finish.
  const needed = examAiCalls(texts.filter((text) => text.trim()).length);
  const canGrade = withAi && (needed === 0 || (await hasAiBudget("generate", needed)));

  const tasks = await setTasks(set);
  // Claim, saves and final status commit together: a failed save rolls the claim back, so the
  // run stays in progress, the drafts stay in the browser and the learner can hand in again.
  const saved = await db.transaction(async (tx) => {
    // The claim also stops a double hand-in from saving anything twice.
    const claimed = await tx
      .update(tcfWritingAttempts)
      .set({ status: "grading", finishedAt: new Date() })
      .where(and(eq(tcfWritingAttempts.id, attempt.id), eq(tcfWritingAttempts.status, "in_progress")))
      .returning({ id: tcfWritingAttempts.id });
    if (claimed.length === 0) return null;

    const ids: Array<string | null> = [];
    for (const [i, text] of texts.entries()) {
      if (!text.trim()) {
        ids.push(null);
        continue;
      }
      const taskId = await ensureWritingTask(user.id, tasks[i], tx);
      ids.push(await saveSubmission({ userId: user.id, taskId, contentFr: text, withAi }, tx));
    }
    const savedIds = ids.filter((id): id is string => id !== null);

    let status: AttemptStatus = "grading";
    if (!withAi) status = "done";
    else if (!canGrade) {
      status = "failed";
      if (savedIds.length > 0) await tx.update(submissions).set({ feedbackStatus: "failed" }).where(inArray(submissions.id, savedIds));
    }
    await tx
      .update(tcfWritingAttempts)
      .set({ status, submission1Id: ids[0], submission2Id: ids[1], submission3Id: ids[2] })
      .where(eq(tcfWritingAttempts.id, attempt.id));
    return savedIds;
  });
  if (!saved) redirect(`/practice/exams/${attempt.id}`);

  if (canGrade) {
    after(async () => {
      await Promise.all(saved.map((id) => runFeedback(user.id, id)));
      await maybeScoreAttempt(user.id, attempt.id);
    });
  }
  revalidateWriting();
  redirect(`/practice/exams/${attempt.id}`);
}

export async function getWritingExamResult(attemptId: string): Promise<{
  attemptId: string;
  status: AttemptStatus;
  score: number | null;
  nclc: number | null;
  scoreReason: string | null;
  /** Hand-in time while grading; when it was scored once done. */
  finishedAt: Date | null;
  set: { month: string; number: number } | null;
  tasks: Array<{
    task: WritingTaskText;
    submission: { id: string; wordCount: number; feedbackStatus: string; examReview: ExamReview | null } | null;
  }>;
} | null> {
  const { user, sampleOnly } = await requireTcfPractice();
  const attempt = await ownAttempt(user.id, attemptId);
  if (!attempt) return null;
  const [set] = attempt.setId ? await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.id, attempt.setId)) : [];
  if (!set || !isSetInScope(sampleOnly ? "sample" : "full", set)) return null;
  const tasks = await setTasks(set);
  const subIds = [attempt.submission1Id, attempt.submission2Id, attempt.submission3Id];
  const rows = await db
    .select({
      id: submissions.id,
      wordCount: submissions.wordCount,
      feedbackStatus: submissions.feedbackStatus,
      examReview: submissions.examReview,
    })
    .from(submissions)
    .where(and(eq(submissions.userId, user.id), inArray(submissions.id, subIds.filter((id): id is string => id !== null))));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    attemptId: attempt.id,
    status: attempt.status as AttemptStatus,
    score: attempt.score,
    nclc: attempt.nclc,
    scoreReason: attempt.scoreReason,
    finishedAt: attempt.finishedAt,
    set: { month: set.month, number: set.number },
    tasks: tasks.map((task, i) => {
      const sub = subIds[i] ? byId.get(subIds[i]!) : undefined;
      return {
        task: toText(task),
        submission: sub ? { id: sub.id, wordCount: sub.wordCount, feedbackStatus: sub.feedbackStatus, examReview: sub.examReview ?? null } : null,
      };
    }),
  };
}

export async function retryWritingExamGrading(attemptId: string): Promise<{ ok: boolean }> {
  const { user } = await requireTcfPractice();
  await requireFeature("ai");
  await assertAiBudget("generate");
  const attempt = await ownAttempt(user.id, attemptId);
  // A run stuck in grading (its background job died with the server) can be retried too.
  const stuck =
    (attempt?.status === "grading" || attempt?.status === "scoring") &&
    !!attempt.finishedAt &&
    Date.now() - attempt.finishedAt.getTime() > GRADING_STALE_MS;
  if (!attempt || (attempt.status !== "failed" && !stuck)) return { ok: false };
  const claimable = and(
    eq(tcfWritingAttempts.id, attempt.id),
    stuck
      ? and(inArray(tcfWritingAttempts.status, ["grading", "scoring"]), lt(tcfWritingAttempts.finishedAt, new Date(Date.now() - GRADING_STALE_MS)))
      : eq(tcfWritingAttempts.status, "failed"),
  );

  const subIds = [attempt.submission1Id, attempt.submission2Id, attempt.submission3Id].filter((id): id is string => id !== null);
  const failed = subIds.length
    ? await db
        .select({ id: submissions.id })
        .from(submissions)
        .where(
          and(
            eq(submissions.userId, user.id),
            inArray(submissions.id, subIds),
            inArray(submissions.feedbackStatus, stuck ? ["failed", "pending"] : ["failed"]),
          ),
        )
    : [];
  // Every call it will start (each failed task, then the set score) must fit today's budget.
  if (!(await hasAiBudget("generate", failed.length + 1))) {
    await assertAiBudget(...Array<"generate">(failed.length + 1).fill("generate"));
    throw new UserFacingError(user.access === "guest" ? "GUEST_AI_DAILY_LIMIT" : "AI_DAILY_LIMIT");
  }
  // Claim before touching anything, so a second tab's retry starts no calls of its own.
  const claimed = await db
    .update(tcfWritingAttempts)
    .set({ status: "grading", finishedAt: new Date() })
    .where(claimable)
    .returning({ id: tcfWritingAttempts.id });
  if (claimed.length === 0) return { ok: false };
  if (failed.length > 0) {
    await db.update(submissions).set({ feedbackStatus: "pending" }).where(inArray(submissions.id, failed.map((row) => row.id)));
  }
  await Promise.all(failed.map((row) => runFeedback(user.id, row.id)));
  await maybeScoreAttempt(user.id, attempt.id);

  const [final] = await db.select({ status: tcfWritingAttempts.status }).from(tcfWritingAttempts).where(eq(tcfWritingAttempts.id, attempt.id));
  revalidateWriting();
  return { ok: final?.status === "done" };
}
