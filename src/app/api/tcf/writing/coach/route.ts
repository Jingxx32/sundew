import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { requireFeature } from "@/lib/access/guard";
import { assertTcfWritingTaskInScope, requireTcfPractice } from "@/lib/access/tcf-guard";
import { runWritingCoachTurn } from "@/lib/ai/writing-coach";
import { db } from "@/lib/db";
import {
  tcfWritingCoachMessages,
  tcfWritingCoachSessions,
  tcfWritingScenarios,
  tcfWritingTasks,
} from "@/lib/db/schema";
import { stripLegacyDrafts } from "@/lib/tcf-writing/coach/article";
import { buildCoachMessages, type CoachScenarioContext } from "@/lib/tcf-writing/coach/prompt";
import {
  COACH_MAX_TURNS,
  COACH_THREAD_RESEND_LIMIT,
  encodeCoachEvent,
  type CoachStreamEvent,
} from "@/lib/tcf-writing/coach/schemas";
import { knownErrorResponse } from "@/lib/route-error";
import { UserFacingError } from "@/lib/user-error";

export const runtime = "nodejs";
export const maxDuration = 60;

const BodySchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().trim().max(2000).default(""),
  mode: z.enum(["chat", "brainstorm"]).default("chat"),
});

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }

  let user;
  let sampleOnly = false;
  try {
    user = await requireFeature("tcf");
    ({ sampleOnly } = await requireTcfPractice());
  } catch (error) {
    const known = knownErrorResponse(error);
    if (known) return known;
    throw error;
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }
  const body = BodySchema.safeParse(json);
  if (!body.success) return Response.json({ error: "Invalid body" }, { status: 400 });

  const { sessionId, message, mode } = body.data;
  if (mode === "chat" && !message) {
    return Response.json({ error: "Message is required" }, { status: 400 });
  }

  const [session] = await db
    .select()
    .from(tcfWritingCoachSessions)
    .where(and(eq(tcfWritingCoachSessions.id, sessionId), eq(tcfWritingCoachSessions.userId, user.id)))
    .limit(1);

  if (!session) return Response.json({ error: "Session not found" }, { status: 404 });
  try {
    await assertTcfWritingTaskInScope(sampleOnly, session.tcfWritingTaskId);
  } catch (error) {
    const known = knownErrorResponse(error);
    if (known) return known;
    throw error;
  }
  if (session.status !== "active") {
    return Response.json({ error: "This coaching session is already finished." }, { status: 409 });
  }
  if (session.turnCount >= COACH_MAX_TURNS) {
    return Response.json(
      { error: "Turn limit reached for this session. Move to the answer box or start over." },
      { status: 429 },
    );
  }

  const [taskRow] = await db
    .select({
      task: tcfWritingTasks,
      scenario: tcfWritingScenarios,
    })
    .from(tcfWritingTasks)
    .leftJoin(tcfWritingScenarios, eq(tcfWritingScenarios.id, tcfWritingTasks.scenarioId))
    .where(eq(tcfWritingTasks.id, session.tcfWritingTaskId))
    .limit(1);

  if (!taskRow || taskRow.task.tache !== 1) {
    return Response.json({ error: "Task not found" }, { status: 404 });
  }

  const recentDesc = await db
    .select({
      role: tcfWritingCoachMessages.role,
      content: tcfWritingCoachMessages.content,
      partId: tcfWritingCoachMessages.partId,
    })
    .from(tcfWritingCoachMessages)
    .where(eq(tcfWritingCoachMessages.sessionId, session.id))
    .orderBy(desc(tcfWritingCoachMessages.createdAt))
    .limit(COACH_THREAD_RESEND_LIMIT);
  const thread = recentDesc.reverse();

  const ideaMap = stripLegacyDrafts(session.ideaMap);
  const activePartId = ideaMap?.focusPartId || null;
  const attemptedPartIds = new Set<string>();
  for (const m of thread) {
    if (m.role === "user" && m.partId) attemptedPartIds.add(m.partId);
  }
  if (mode === "chat" && activePartId) attemptedPartIds.add(activePartId);

  const scenario: CoachScenarioContext | null = taskRow.scenario
    ? {
        category: taskRow.scenario.category,
        tag: taskRow.scenario.tag,
        register: taskRow.scenario.register,
        format: taskRow.scenario.format,
        title: taskRow.scenario.title,
      }
    : null;

  const userDisplayMessage =
    mode === "brainstorm"
      ? message || "No ideas yet — give me some content ideas to talk about."
      : message;

  const messages = buildCoachMessages({
    promptFr: taskRow.task.promptFr,
    scenario,
    rawIdeas: session.rawIdeas,
    ideaMap,
    article: session.article,
    thread,
    userMessage: message,
    mode,
  });

  // Preserve the learner's first idea dump automatically if they send a chat turn before IdeaMap exists.
  const initialRawIdeas =
    mode === "chat" && !session.rawIdeas.trim() && !ideaMap ? message : session.rawIdeas;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: CoachStreamEvent) => {
        if (request.signal.aborted) return;
        controller.enqueue(encoder.encode(encodeCoachEvent(event)));
      };

      try {
        const result = await runWritingCoachTurn({
          messages,
          state: {
            ideaMap,
            rawIdeas: initialRawIdeas,
            sessionStatus: session.status,
            attemptedPartIds,
            article: session.article,
            suggestions: [],
          },
          signal: request.signal,
          emit: send,
        });

        if (request.signal.aborted) {
          controller.close();
          return;
        }

        const assistantText = result.assistantText || "Ready for your next step!";
        const userAt = new Date();
        const nextTurnCount = session.turnCount + 1;

        const messageId = await db.transaction(async (tx) => {
          await tx.insert(tcfWritingCoachMessages).values({
            userId: user.id,
            sessionId: session.id,
            role: "user",
            content: userDisplayMessage,
            partId: activePartId,
            createdAt: userAt,
          });
          const [savedAssistant] = await tx
            .insert(tcfWritingCoachMessages)
            .values({
              userId: user.id,
              sessionId: session.id,
              role: "assistant",
              content: assistantText,
              partId: result.ideaMap?.focusPartId ?? activePartId,
              suggestions: result.suggestions.length > 0 ? result.suggestions : null,
              createdAt: new Date(userAt.getTime() + 1),
            })
            .returning({ id: tcfWritingCoachMessages.id });

          await tx
            .update(tcfWritingCoachSessions)
            .set({
              ideaMap: result.ideaMap,
              rawIdeas: result.rawIdeas,
              status: result.sessionStatus,
              turnCount: nextTurnCount,
              updatedAt: new Date(),
            })
            .where(eq(tcfWritingCoachSessions.id, session.id));

          return savedAssistant.id;
        });

        send({ type: "done", messageId, turnCount: nextTurnCount });
      } catch (error) {
        if (!request.signal.aborted) {
          console.error("writing-coach: turn failed", error);
          const msg = error instanceof UserFacingError ? error.message : "Coach reply interrupted. Try again.";
          send({ type: "error", message: msg });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
