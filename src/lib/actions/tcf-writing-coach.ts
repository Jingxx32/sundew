"use server";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { assertAiAllowed, assertAiBudget } from "@/lib/access/ai-guard";
import { requireFeature } from "@/lib/access/guard";
import { assertTcfWritingTaskInScope, requireTcfPractice } from "@/lib/access/tcf-guard";
import { db } from "@/lib/db";
import { tcfWritingCoachMessages, tcfWritingCoachSessions, tcfWritingTasks } from "@/lib/db/schema";
import {
  addArticleEntry,
  articleWords,
  editArticleEntry,
  moveArticleEntry,
  removeArticleEntry,
  stripLegacyDrafts,
} from "@/lib/tcf-writing/coach/article";
import type {
  CoachArticleEntry,
  CoachSessionStatus,
  CoachSuggestion,
  IdeaMap,
} from "@/lib/tcf-writing/coach/schemas";
import { UserFacingError } from "@/lib/user-error";

export type WritingCoachMessageDTO = {
  id: string;
  role: "user" | "assistant";
  content: string;
  partId: string | null;
  suggestions: CoachSuggestion[] | null;
};

export type WritingCoachArticleDTO = {
  article: CoachArticleEntry[];
  articleWords: number;
};

export type WritingCoachSessionDTO = {
  id: string;
  taskId: string;
  status: CoachSessionStatus;
  rawIdeas: string;
  ideaMap: IdeaMap | null;
  turnCount: number;
  article: CoachArticleEntry[];
  articleWords: number;
  messages: WritingCoachMessageDTO[];
};

async function loadMessages(sessionId: string): Promise<WritingCoachMessageDTO[]> {
  return db
    .select({
      id: tcfWritingCoachMessages.id,
      role: tcfWritingCoachMessages.role,
      content: tcfWritingCoachMessages.content,
      partId: tcfWritingCoachMessages.partId,
      suggestions: tcfWritingCoachMessages.suggestions,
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
    ideaMap: stripLegacyDrafts(row.ideaMap),
    turnCount: row.turnCount,
    article: row.article,
    articleWords: articleWords(row.article),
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

/** The task of a non-abandoned session the user owns; anything else is refused. */
async function ownedSessionTaskId(userId: string, sessionId: string): Promise<string> {
  const [row] = await db
    .select({ taskId: tcfWritingCoachSessions.tcfWritingTaskId })
    .from(tcfWritingCoachSessions)
    .where(
      and(
        eq(tcfWritingCoachSessions.id, sessionId),
        eq(tcfWritingCoachSessions.userId, userId),
        ne(tcfWritingCoachSessions.status, "abandoned"),
      ),
    )
    .limit(1);
  if (!row) throw new UserFacingError("FORBIDDEN");
  return row.taskId;
}

/** Applies one learner change to the article under a row lock, so quick taps never lose an entry. */
async function changeArticle(
  sessionId: string,
  change: (
    article: CoachArticleEntry[],
    ctx: { tx: Parameters<Parameters<typeof db.transaction>[0]>[0]; partOrder: string[] },
  ) => Promise<CoachArticleEntry[]>,
): Promise<WritingCoachArticleDTO> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ article: tcfWritingCoachSessions.article, ideaMap: tcfWritingCoachSessions.ideaMap })
      .from(tcfWritingCoachSessions)
      .where(eq(tcfWritingCoachSessions.id, sessionId))
      .for("update");
    const partOrder = row.ideaMap?.parts.map((p) => p.id) ?? [];
    const next = await change(row.article, { tx, partOrder });
    if (next !== row.article) {
      await tx
        .update(tcfWritingCoachSessions)
        .set({ article: next, updatedAt: new Date() })
        .where(eq(tcfWritingCoachSessions.id, sessionId));
    }
    return { article: next, articleWords: articleWords(next) };
  });
}

/** Adds a coach suggestion (by id) or the learner's own sentence to the article. No AI. */
export async function addCoachArticleEntry(
  sessionId: string,
  input: { suggestionId: string } | { text: string; partId: string | null },
): Promise<WritingCoachArticleDTO> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfWritingTaskInScope(sampleOnly, await ownedSessionTaskId(user.id, sessionId));

  return changeArticle(sessionId, async (article, { tx, partOrder }) => {
    if ("suggestionId" in input) {
      const messages = await tx
        .select({ suggestions: tcfWritingCoachMessages.suggestions })
        .from(tcfWritingCoachMessages)
        .where(and(eq(tcfWritingCoachMessages.sessionId, sessionId), eq(tcfWritingCoachMessages.role, "assistant")));
      const suggestion = messages.flatMap((m) => m.suggestions ?? []).find((sg) => sg.id === input.suggestionId);
      if (!suggestion) throw new UserFacingError("FORBIDDEN");
      return addArticleEntry(
        article,
        { partId: suggestion.partId, text: suggestion.french, suggestionId: suggestion.id },
        randomUUID(),
        partOrder,
      );
    }
    return addArticleEntry(article, { partId: input.partId, text: input.text, suggestionId: null }, randomUUID(), partOrder);
  });
}

export async function editCoachArticleEntry(
  sessionId: string,
  entryId: string,
  text: string,
): Promise<WritingCoachArticleDTO> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfWritingTaskInScope(sampleOnly, await ownedSessionTaskId(user.id, sessionId));
  return changeArticle(sessionId, async (article) => editArticleEntry(article, entryId, text));
}

export async function removeCoachArticleEntry(sessionId: string, entryId: string): Promise<WritingCoachArticleDTO> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfWritingTaskInScope(sampleOnly, await ownedSessionTaskId(user.id, sessionId));
  return changeArticle(sessionId, async (article) => removeArticleEntry(article, entryId));
}

export async function moveCoachArticleEntry(
  sessionId: string,
  entryId: string,
  direction: -1 | 1,
): Promise<WritingCoachArticleDTO> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfWritingTaskInScope(sampleOnly, await ownedSessionTaskId(user.id, sessionId));
  return changeArticle(sessionId, async (article) => moveArticleEntry(article, entryId, direction === -1 ? -1 : 1));
}
