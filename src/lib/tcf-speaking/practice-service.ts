import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { speakingPrompts, speakingSessions, tcfSpeakingScenarios, tcfSpeakingTasks } from "@/lib/db/schema";
import { upsertBankPrompt } from "./bank-prompt";
import { SPEAKING_CATEGORIES, speakingCategory, type SpeakingBankTache } from "./constants";
import {
  checkGoals,
  choosePrompt,
  matchesTopic,
  skipTask,
  type ChatPracticeReport,
  type PracticeCorrection,
  type PracticeGoalCode,
} from "./practice";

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

/** A prompt to practise, or the categories to choose from when none fits the request. */
export async function loadPracticeTask(
  userId: string,
  { tache, topic = "", repeat = false, skip }: { tache: SpeakingBankTache; topic?: string; repeat?: boolean; skip?: string },
): Promise<
  | { found: true; practiceId: string; task: PracticeTask; practised: number; lastFocus: string[] }
  | { found: false; categories: { category: string; prompts: number }[] }
> {
  const [rows, history, recent] = await Promise.all([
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
    db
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
      .limit(LAST_FOCUS),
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
    lastFocus: recent.flatMap(({ report }) => (report ? [report.nextFocus] : [])),
  };
}

/** Saves one finished practice. The same `practiceId` and prompt again replace it. */
export async function savePractice(
  userId: string,
  input: { practiceId: string; taskId: string; met: PracticeGoalCode[]; corrections: PracticeCorrection[]; nextFocus: string },
): Promise<
  | { saved: true; tache: SpeakingBankTache; met: PracticeGoalCode[]; missing: PracticeGoalCode[] }
  | { saved: false; reason: "unknown_task" | "id_taken" }
  | { saved: false; reason: "wrong_goals"; tache: SpeakingBankTache; wrong: PracticeGoalCode[] }
> {
  const [task] = await db
    .select({
      id: tcfSpeakingTasks.id,
      tache: tcfSpeakingTasks.tache,
      promptFr: tcfSpeakingTasks.promptFr,
      duplicateOfId: tcfSpeakingTasks.duplicateOfId,
      scenarioTitle: tcfSpeakingScenarios.title,
    })
    .from(tcfSpeakingTasks)
    .leftJoin(tcfSpeakingScenarios, eq(tcfSpeakingTasks.scenarioId, tcfSpeakingScenarios.id))
    .where(eq(tcfSpeakingTasks.id, input.taskId))
    .limit(1);
  if (!task || (task.tache !== 2 && task.tache !== 3)) return { saved: false, reason: "unknown_task" };

  const tache = task.tache;
  const goals = checkGoals(tache, input.met);
  if (!goals.ok) return { saved: false, reason: "wrong_goals", tache, wrong: goals.wrong };

  const report: ChatPracticeReport = {
    version: 1,
    tache,
    met: goals.met,
    corrections: input.corrections,
    nextFocus: input.nextFocus,
  };
  const saved = await db.transaction(async (tx) => {
    const promptId = await upsertBankPrompt(tx, task);
    const now = new Date();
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
          eq(speakingSessions.promptId, promptId),
        ),
      })
      .returning({ id: speakingSessions.id });
    return Boolean(row);
  });
  return saved ? { saved, tache, met: goals.met, missing: goals.missing } : { saved, reason: "id_taken" };
}
