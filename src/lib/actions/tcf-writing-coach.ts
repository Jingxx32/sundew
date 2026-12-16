"use server";

import { and, asc, desc, eq, ne } from "drizzle-orm";
import { assertAiAllowed, assertAiBudget } from "@/lib/access/ai-guard";
import { requireFeature } from "@/lib/access/guard";
import { assertTcfWritingTaskInScope, requireTcfPractice } from "@/lib/access/tcf-guard";
import { db } from "@/lib/db";
import { tcfWritingCoachMessages, tcfWritingCoachSessions, tcfWritingTasks } from "@/lib/db/schema";
import { totalDraftWords } from "@/lib/tcf-writing/coach/prompt";
import type { CoachSessionStatus, IdeaMap } from "@/lib/tcf-writing/coach/schemas";

export type WritingCoachMessageDTO = {
  id: string;
  role: "user" | "assistant";
  content: string;
  partId: string | null;
};

export type WritingCoachSessionDTO = {
  id: string;
  taskId: string;
  status: CoachSessionStatus;
  rawIdeas: string;
  ideaMap: IdeaMap | null;
  turnCount: number;
  totalDraftWords: number;
  messages: WritingCoachMessageDTO[];
};

async function loadMessages(sessionId: string): Promise<WritingCoachMessageDTO[]> {
  return db
    .select({
      id: tcfWritingCoachMessages.id,
      role: tcfWritingCoachMessages.role,
      content: tcfWritingCoachMessages.content,
      partId: tcfWritingCoachMessages.partId,
    })
    .from(tcfWritingCoachMessages)
    .where(eq(tcfWritingCoachMessages.sessionId, sessionId))
    .orderBy(asc(tcfWritingCoachMessages.createdAt));
}

function toDTO(
  row: typeof tcfWritingCoachSessions.$inferSelect,
  messages: WritingCoachMessageDTO[],
): WritingCoachSessionDTO {
  return {
    id: row.id,
    taskId: row.tcfWritingTaskId,
    status: row.status,
    rawIdeas: row.rawIdeas,
    ideaMap: row.ideaMap ?? null,
    turnCount: row.turnCount,
    totalDraftWords: totalDraftWords(row.ideaMap ?? null),
    messages,
  };
}

/** Returns the learner's latest active or completed coaching session for a Tâche 1 task. */
export async function getWritingCoachSession(tcfWritingTaskId: string): Promise<WritingCoachSessionDTO | null> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfWritingTaskInScope(sampleOnly, tcfWritingTaskId);

  const [session] = await db
    .select()
    .from(tcfWritingCoachSessions)
    .where(
      and(
        eq(tcfWritingCoachSessions.userId, user.id),
        eq(tcfWritingCoachSessions.tcfWritingTaskId, tcfWritingTaskId),
        ne(tcfWritingCoachSessions.status, "abandoned"),
      ),
    )
    .orderBy(desc(tcfWritingCoachSessions.updatedAt))
    .limit(1);

  if (!session) return null;
  const messages = await loadMessages(session.id);
  return toDTO(session, messages);
}

/**
 * Resumes an active session if present (no budget charge), or starts a fresh Tâche 1 session
 * (charges 1 `coach` credit once per session; admins are unlimited).
 */
export async function startWritingCoachSession(
  tcfWritingTaskId: string,
  options?: { reset?: boolean },
): Promise<WritingCoachSessionDTO> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfWritingTaskInScope(sampleOnly, tcfWritingTaskId);
  const reset = options?.reset === true;

  const [task] = await db
    .select({ id: tcfWritingTasks.id, tache: tcfWritingTasks.tache })
    .from(tcfWritingTasks)
    .where(eq(tcfWritingTasks.id, tcfWritingTaskId))
    .limit(1);
  if (!task || task.tache !== 1) {
    throw new Error("Writing coach is only available for Tâche 1 tasks.");
  }

  const [existingActive] = await db
    .select()
    .from(tcfWritingCoachSessions)
    .where(
      and(
        eq(tcfWritingCoachSessions.userId, user.id),
        eq(tcfWritingCoachSessions.tcfWritingTaskId, tcfWritingTaskId),
        eq(tcfWritingCoachSessions.status, "active"),
      ),
    )
    .limit(1);

  if (existingActive && !reset) {
    const messages = await loadMessages(existingActive.id);
    return toDTO(existingActive, messages);
  }

  // Check and charge the daily coach session bucket once per new session.
  await assertAiBudget("coach");
  await assertAiAllowed("coach");

  const created = await db.transaction(async (tx) => {
    await tx
      .update(tcfWritingCoachSessions)
      .set({ status: "abandoned", updatedAt: new Date() })
      .where(
        and(
          eq(tcfWritingCoachSessions.userId, user.id),
          eq(tcfWritingCoachSessions.tcfWritingTaskId, tcfWritingTaskId),
          eq(tcfWritingCoachSessions.status, "active"),
        ),
      );
    const [row] = await tx
      .insert(tcfWritingCoachSessions)
      .values({
        userId: user.id,
        tcfWritingTaskId,
        status: "active",
        rawIdeas: "",
        ideaMap: null,
        turnCount: 0,
      })
      .returning();
    return row;
  });

  return toDTO(created, []);
}
