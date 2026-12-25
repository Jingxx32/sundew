import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { submissions, tcfWritingTasks, writingTasks, type TcfWritingSet, type TcfWritingTask } from "@/lib/db/schema";
import type { Dbx } from "@/lib/vocabulary/helpers";
import { TACHE3_INSTRUCTION, TACHE_RULES, type Tache } from "./constants";

/** The prompt the feedback model reads: Tâche 3 includes both documents it must summarise. */
export function tcfPromptForAi(task: TcfWritingTask): string {
  if (task.tache !== 3) return task.promptFr;
  return [
    task.title,
    task.promptFr,
    TACHE3_INSTRUCTION,
    `Document 1: ${task.document1 ?? ""}`,
    `Document 2: ${task.document2 ?? ""}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * A set's three tasks in Tâche order. For a run that was handed in, pass its submissions: an answered
 * task is the one the text was written for, even if the set shows another wording since.
 */
export async function attemptTasks(
  set: Pick<TcfWritingSet, "task1Id" | "task2Id" | "task3Id">,
  submissionIds: Array<string | null> = [],
): Promise<[TcfWritingTask, TcfWritingTask, TcfWritingTask]> {
  const answered = submissionIds.filter((id): id is string => id !== null);
  const written = answered.length
    ? await db
        .select({ submissionId: submissions.id, taskId: writingTasks.tcfWritingTaskId })
        .from(submissions)
        .innerJoin(writingTasks, eq(submissions.taskId, writingTasks.id))
        .where(inArray(submissions.id, answered))
    : [];
  const taskOf = new Map(written.map((row) => [row.submissionId, row.taskId]));
  const ids = [set.task1Id, set.task2Id, set.task3Id].map((id, i) => taskOf.get(submissionIds[i] ?? "") ?? id);
  const rows = await db.select().from(tcfWritingTasks).where(inArray(tcfWritingTasks.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)!) as [TcfWritingTask, TcfWritingTask, TcfWritingTask];
}

/** The user's own writing task for a TCF task, created on first use and reused after. */
export async function ensureWritingTask(userId: string, task: TcfWritingTask, dbx: Dbx = db): Promise<string> {
  const existing = await dbx
    .select({ id: writingTasks.id })
    .from(writingTasks)
    .where(and(eq(writingTasks.userId, userId), eq(writingTasks.tcfWritingTaskId, task.id)))
    .limit(1)
    .then((r) => r[0] ?? null);
  if (existing) return existing.id;

  const rules = TACHE_RULES[task.tache as Tache];
  // A concurrent first answer may insert first (unique per user and TCF task): then reuse its row.
  const [inserted] = await dbx
    .insert(writingTasks)
    .values({
      id: randomUUID(),
      userId,
      promptEn: task.tache === 3 ? `${task.title ? `${task.title} — ` : ""}${TACHE3_INSTRUCTION}` : task.promptFr,
      targetWords: [],
      targetGrammar: [],
      difficulty: "B2",
      minWordCount: rules.minWords,
      maxWordCount: rules.maxWords,
      tcfWritingTaskId: task.id,
    })
    .onConflictDoNothing()
    .returning({ id: writingTasks.id });
  if (inserted) return inserted.id;
  const [row] = await dbx
    .select({ id: writingTasks.id })
    .from(writingTasks)
    .where(and(eq(writingTasks.userId, userId), eq(writingTasks.tcfWritingTaskId, task.id)))
    .limit(1);
  return row.id;
}
