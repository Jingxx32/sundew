import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { writingTasks, type TcfWritingTask } from "@/lib/db/schema";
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
