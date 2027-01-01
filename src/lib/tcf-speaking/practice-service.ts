import "server-only";

import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { speakingPrompts, speakingSessions, tcfSpeakingExams, tcfSpeakingScenarios, tcfSpeakingTasks } from "@/lib/db/schema";
import { upsertBankPrompt } from "./bank-prompt";
import { SPEAKING_CATEGORIES, speakingCategory, type SpeakingBankTache, type SpeakingTache } from "./constants";
import {
  choosePrompt,
  drawThemes,
  matchesTopic,
  practiceProblem,
  PRACTICE_GOALS,
  skipTask,
  type ChatPracticeReport,
  type PracticeGoalCode,
  type PracticeInput,
  type PracticeReview,
} from "./practice";
import { examMark } from "./rating";

/**
 * Speaking practice with Claude for one learner, called by the connector (`/api/mcp`), which
 * decides who the learner is. It reads the whole bank: before other people can connect, limit
 * it to what their access allows, as `src/lib/actions/tcf-speaking.ts` does.
 */

const LAST_FOCUS = 3;

export type PracticeTask = {
  id: string;
  tache: SpeakingBankTache;
  promptFr: string;
  translationEn: string | null;
  category: string | null;
  scenario: string | null;
};

/** What to work on next, from the user's latest practices of one Tâche with Claude, newest first. */
async function recentFocus(userId: string, tache: SpeakingTache): Promise<string[]> {
  const rows = await db
    .select({ report: speakingSessions.report })
    .from(speakingSessions)
    .where(
      and(
        eq(speakingSessions.userId, userId),
        eq(speakingSessions.mode, "chat_practice"),
        sql`${speakingSessions.report}->>'tache' = ${String(tache)}`,
      ),
    )
    .orderBy(desc(speakingSessions.startedAt))
    .limit(LAST_FOCUS);
  return rows.flatMap(({ report }) => (report ? [report.nextFocus] : []));
}

/** Tâche 1: three themes to ask about. */
export async function loadInterview(userId: string): Promise<{ practiceId: string; themes: string[]; lastFocus: string[] }> {
  return { practiceId: crypto.randomUUID(), themes: drawThemes(), lastFocus: await recentFocus(userId, 1) };
}

/** A whole mock exam; null when the bank is empty. */
export async function loadExam(
  userId: string,
): Promise<{ practiceId: string; themes: string[]; tache2: PracticeTask; tache3: PracticeTask } | null> {
  const [tache2, tache3] = await Promise.all([loadPracticeTask(userId, { tache: 2 }), loadPracticeTask(userId, { tache: 3 })]);
  if (!tache2.found || !tache3.found) return null;
  return { practiceId: crypto.randomUUID(), themes: drawThemes(), tache2: tache2.task, tache3: tache3.task };
}

/** A prompt to practise, or the categories to choose from when none fits the request. */
export async function loadPracticeTask(
  userId: string,
  { tache, topic = "", repeat = false, skip }: { tache: SpeakingBankTache; topic?: string; repeat?: boolean; skip?: string },
): Promise<
  | { found: true; practiceId: string; task: PracticeTask; practised: number; lastFocus: string[] }
  | { found: false; categories: { category: string; prompts: number }[] }
> {
  const [rows, history, lastFocus] = await Promise.all([
    db
      .select({
        id: tcfSpeakingTasks.id,
        promptFr: tcfSpeakingTasks.promptFr,
        translationEn: tcfSpeakingTasks.translationEn,
        category: tcfSpeakingScenarios.category,
        scenario: tcfSpeakingScenarios.title,
      })
      .from(tcfSpeakingTasks)
      .leftJoin(tcfSpeakingScenarios, eq(tcfSpeakingTasks.scenarioId, tcfSpeakingScenarios.id))
      .where(and(eq(tcfSpeakingTasks.tache, tache), isNull(tcfSpeakingTasks.duplicateOfId))),
    // Every completed session counts as practice, as in the bank; `repeat` looks at Claude's only.
    db
      .select({
        taskId: speakingPrompts.tcfSpeakingTaskId,
        practised: sql<number>`count(*)::int`,
        lastWithClaude: sql<number | null>`extract(epoch from max(${speakingSessions.startedAt}) filter (where ${speakingSessions.mode} = 'chat_practice'))::float8`,
      })
      .from(speakingSessions)
      .innerJoin(speakingPrompts, eq(speakingSessions.promptId, speakingPrompts.id))
      .where(and(eq(speakingSessions.userId, userId), eq(speakingSessions.status, "completed")))
      .groupBy(speakingPrompts.tcfSpeakingTaskId),
    recentFocus(userId, tache),
  ]);

  const byTask = new Map(history.map((row) => [row.taskId, row]));
  const prompts = rows.map((row) => ({
    task: { ...row, tache, category: speakingCategory(tache, row.category)?.label ?? null } satisfies PracticeTask,
    practised: byTask.get(row.id)?.practised ?? 0,
    lastWithClaude: byTask.get(row.id)?.lastWithClaude ?? null,
  }));
  const onTopic = prompts.filter(({ task }) => matchesTopic(topic, [task.promptFr, task.translationEn, task.scenario, task.category]));
  const chosen = repeat
    ? skipTask(onTopic.filter((prompt) => prompt.lastWithClaude !== null), skip)
        .toSorted((a, b) => (a.lastWithClaude ?? 0) - (b.lastWithClaude ?? 0))[0]
    : choosePrompt(skipTask(onTopic, skip));

  if (!chosen) {
    return {
      found: false,
      categories: SPEAKING_CATEGORIES[tache].map(({ label }) => ({
        category: label,
        prompts: prompts.filter((prompt) => prompt.task.category === label).length,
      })),
    };
  }
  return {
    found: true,
    practiceId: crypto.randomUUID(),
    task: chosen.task,
    practised: chosen.practised,
    lastFocus,
  };
}

type SavedPractice = {
  saved: true;
  taches: { tache: SpeakingTache; mark: number | null; missing: PracticeGoalCode[] }[];
  /** Out of 20; null for a practice, and for an exam with a Tâche missing or not rated. */
  examMark: number | null;
};

const ID_TAKEN = "This practiceId cannot be used. Ask for a new task or exam and save with its practiceId.";

/** Saves one finished practice or mock exam. The same `practiceId` again replaces it. */
export async function savePractice(userId: string, input: PracticeInput): Promise<SavedPractice | { saved: false; problem: string }> {
  const problem = practiceProblem(input);
  if (problem) return { saved: false, problem };

  const taskIds = input.taches.flatMap(({ tache, taskId }) => (tache !== 1 && taskId ? [taskId] : []));
  const tasks =
    taskIds.length === 0
      ? []
      : await db
          .select({
            id: tcfSpeakingTasks.id,
            tache: tcfSpeakingTasks.tache,
            promptFr: tcfSpeakingTasks.promptFr,
            duplicateOfId: tcfSpeakingTasks.duplicateOfId,
            scenarioTitle: tcfSpeakingScenarios.title,
          })
          .from(tcfSpeakingTasks)
          .leftJoin(tcfSpeakingScenarios, eq(tcfSpeakingTasks.scenarioId, tcfSpeakingScenarios.id))
          .where(inArray(tcfSpeakingTasks.id, taskIds));
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  for (const { tache, taskId } of input.taches) {
    if (tache === 1) continue;
    const task = taskById.get(taskId ?? "");
    if (!task) return { saved: false, problem: "No speaking prompt has this id. Use the taskId you were given." };
    if (task.tache !== tache) return { saved: false, problem: `This taskId belongs to Tâche ${task.tache}.` };
  }

  const ratings = input.taches.map(({ rating }) => (rating ? { mark: rating.mark, reason: rating.reason } : null));
  const review: PracticeReview = {
    criteria: ratings.some(Boolean) ? (input.criteria ?? null) : null,
    corrections: input.corrections,
    summary: input.summary,
  };
  const reports = input.taches.map(({ tache, met = [], nextFocus }, index): ChatPracticeReport => ({
    version: 2,
    tache,
    met: PRACTICE_GOALS[tache].map((goal) => goal.code).filter((code) => met.includes(code)),
    nextFocus,
    rating: ratings[index],
    review: input.kind === "practice" ? review : null,
  }));
  const mark = input.kind === "exam" ? examMark(ratings) : null;

  const saved = await db.transaction(async (tx) => {
    const now = new Date();
    const promptIds: (string | null)[] = [];
    for (const { tache, taskId } of input.taches) {
      const task = tache === 1 ? undefined : taskById.get(taskId ?? "");
      promptIds.push(task ? await upsertBankPrompt(tx, task) : null);
    }

    if (input.kind === "practice") {
      const [report] = reports;
      const [promptId] = promptIds;
      const [exam] = await tx.select({ id: tcfSpeakingExams.id }).from(tcfSpeakingExams).where(eq(tcfSpeakingExams.id, input.practiceId));
      if (exam) return false;
      // The id comes back from the chat, so it may only replace this user's own practice of this prompt.
      const [row] = await tx
        .insert(speakingSessions)
        .values({ id: input.practiceId, userId, promptId, mode: "chat_practice", status: "completed", report, startedAt: now, completedAt: now })
        .onConflictDoUpdate({
          target: speakingSessions.id,
          set: { report, completedAt: now },
          setWhere: and(
            eq(speakingSessions.userId, userId),
            eq(speakingSessions.mode, "chat_practice"),
            promptId ? eq(speakingSessions.promptId, promptId) : isNull(speakingSessions.promptId),
          ),
        })
        .returning({ id: speakingSessions.id });
      return Boolean(row);
    }

    const [exam] = await tx
      .insert(tcfSpeakingExams)
      .values({ id: input.practiceId, userId, mark, review, createdAt: now })
      .onConflictDoUpdate({ target: tcfSpeakingExams.id, set: { mark, review }, setWhere: eq(tcfSpeakingExams.userId, userId) })
      .returning({ id: tcfSpeakingExams.id, createdAt: tcfSpeakingExams.createdAt });
    if (!exam) return false;
    // Also a practice saved with this id before the exam went on.
    await tx
      .delete(speakingSessions)
      .where(
        and(
          eq(speakingSessions.userId, userId),
          eq(speakingSessions.mode, "chat_practice"),
          or(eq(speakingSessions.examId, exam.id), eq(speakingSessions.id, exam.id)),
        ),
      );
    await tx.insert(speakingSessions).values(
      reports.map((report, index) => ({
        userId,
        promptId: promptIds[index],
        examId: exam.id,
        mode: "chat_practice" as const,
        status: "completed" as const,
        report,
        startedAt: exam.createdAt,
        completedAt: now,
      })),
    );
    return true;
  });
  if (!saved) return { saved: false, problem: ID_TAKEN };
  return {
    saved: true,
    taches: reports.map(({ tache, met, rating }) => ({
      tache,
      mark: rating?.mark ?? null,
      missing: PRACTICE_GOALS[tache].map((goal) => goal.code).filter((code) => !met.includes(code)),
    })),
    examMark: mark,
  };
}
