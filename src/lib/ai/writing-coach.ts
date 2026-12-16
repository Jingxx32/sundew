import "server-only";

import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import { countWords } from "@/lib/cefr";
import { getChatAI, MODELS, TUTOR_REASONING } from "./client";
import {
  FinishCoachingArgsSchema,
  LockSentenceArgsSchema,
  UpdateIdeaMapArgsSchema,
  type CoachSessionStatus,
  type CoachStreamEvent,
  type IdeaMap,
} from "@/lib/tcf-writing/coach/schemas";
import { totalDraftWords } from "@/lib/tcf-writing/coach/prompt";

const MAX_TOOL_ROUNDS = 3;

const COACH_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "update_idea_map",
      description:
        "Create or update the learner's IdeaMap after they share, add, drop, or reorder ideas. Always preserve existing drafts on already-locked parts.",
      parameters: {
        type: "object",
        properties: {
          ideaMap: {
            type: "object",
            properties: {
              taskCheck: {
                type: "object",
                properties: {
                  asks: { type: "string" },
                  audience: { type: "string", enum: ["friend", "colleagues", "public", "formal"] },
                  pronoun: { type: "string", enum: ["tu", "vous", "impersonal"] },
                  mustCover: { type: "array", items: { type: "string" } },
                  wordTarget: {
                    type: "array",
                    items: { type: "integer" },
                    minItems: 2,
                    maxItems: 2,
                  },
                },
                required: ["asks", "audience", "pronoun", "mustCover", "wordTarget"],
              },
              parts: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    role: { type: "string", enum: ["opening", "main", "ending"] },
                    ideas: { type: "array", items: { type: "string" } },
                    tenses: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: { name: { type: "string" }, why: { type: "string" } },
                        required: ["name", "why"],
                      },
                    },
                    keyPhrases: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          fr: { type: "string" },
                          meaning: { type: "string" },
                          trap: { type: "string" },
                        },
                        required: ["fr", "meaning"],
                      },
                    },
                    connector: { type: "string" },
                    wordBudget: { type: "integer" },
                    status: { type: "string", enum: ["todo", "coaching", "done"] },
                    draft: { type: "string" },
                  },
                  required: ["id", "role", "ideas", "wordBudget", "status"],
                },
              },
              focusPartId: { type: ["string", "null"] },
            },
            required: ["taskCheck", "parts", "focusPartId"],
          },
          appendRawIdeas: {
            type: "string",
            description: "Optional new raw ideas from the learner to preserve outside the sliding chat window.",
          },
        },
        required: ["ideaMap"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lock_sentence",
      description:
        "Lock the learner's accepted French sentence(s) for a part after they have attempted it, and advance to the next part.",
      parameters: {
        type: "object",
        properties: {
          partId: { type: "string" },
          french: { type: "string", description: "The learner's accepted French sentence(s) for this part." },
          nextFocusPartId: {
            type: ["string", "null"],
            description: "Next part id to coach, or null if all parts are done.",
          },
        },
        required: ["partId", "french"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish_coaching",
      description:
        "Complete the coaching session once all parts have locked drafts and every prompt requirement is covered, transitioning the learner to the rewrite box.",
      parameters: {
        type: "object",
        properties: {
          summaryNote: { type: "string" },
        },
      },
    },
  },
];

const TOOL_LABELS: Record<string, string> = {
  update_idea_map: "Updating your idea map…",
  lock_sentence: "Locking your sentence…",
  finish_coaching: "Checking word count & wrapping up…",
};

export type CoachMutableState = {
  ideaMap: IdeaMap | null;
  rawIdeas: string;
  sessionStatus: CoachSessionStatus;
  /** Part IDs where the learner has already sent at least one message. */
  attemptedPartIds: Set<string>;
};

export type CoachRunResult = {
  assistantText: string;
  ideaMap: IdeaMap | null;
  rawIdeas: string;
  sessionStatus: CoachSessionStatus;
};

type PendingToolCall = { id: string; name: string; arguments: string };

function executeTool(
  name: string,
  rawArgs: string,
  state: CoachMutableState,
  emit: (event: CoachStreamEvent) => void,
): string {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawArgs || "{}");
  } catch {
    return JSON.stringify({ ok: false, error: "Invalid JSON arguments. Please retry with valid JSON." });
  }

  if (name === "update_idea_map") {
    const parsed = UpdateIdeaMapArgsSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return JSON.stringify({ ok: false, error: `Invalid IdeaMap: ${parsed.error.issues[0]?.message ?? "schema error"}` });
    }
    const prevById = new Map((state.ideaMap?.parts ?? []).map((p) => [p.id, p]));
    const mergedParts = parsed.data.ideaMap.parts.map((part) => {
      const prev = prevById.get(part.id);
      // Never accidentally wipe a learner's already-locked draft during a re-plan.
      if (prev?.draft && !part.draft) {
        return { ...part, draft: prev.draft, status: prev.status === "done" ? ("done" as const) : part.status };
      }
      return part;
    });
    state.ideaMap = { ...parsed.data.ideaMap, parts: mergedParts };
    if (parsed.data.appendRawIdeas?.trim()) {
      const nextChunk = parsed.data.appendRawIdeas.trim();
      state.rawIdeas = state.rawIdeas ? `${state.rawIdeas}\n- ${nextChunk}` : nextChunk;
    }
    const words = totalDraftWords(state.ideaMap);
    emit({ type: "idea_map", ideaMap: state.ideaMap, sessionStatus: state.sessionStatus, totalDraftWords: words });
    const plannedBudget = state.ideaMap.parts.reduce((s, p) => s + p.wordBudget, 0);
    return JSON.stringify({ ok: true, partCount: state.ideaMap.parts.length, plannedWordBudget: plannedBudget, totalDraftWords: words });
  }

  if (name === "lock_sentence") {
    const parsed = LockSentenceArgsSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return JSON.stringify({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid arguments" });
    }
    if (!state.ideaMap) {
      return JSON.stringify({ ok: false, error: "No IdeaMap exists yet. Call update_idea_map first." });
    }
    const target = state.ideaMap.parts.find((p) => p.id === parsed.data.partId);
    if (!target) {
      return JSON.stringify({ ok: false, error: `Unknown partId "${parsed.data.partId}".` });
    }
    if (!state.attemptedPartIds.has(parsed.data.partId)) {
      return JSON.stringify({
        ok: false,
        error: "The learner has not attempted this part yet. Let them write first before locking.",
      });
    }
    const updatedParts = state.ideaMap.parts.map((part) =>
      part.id === parsed.data.partId ? { ...part, draft: parsed.data.french, status: "done" as const } : part,
    );
    const nextFocus =
      parsed.data.nextFocusPartId !== undefined
        ? parsed.data.nextFocusPartId
        : (updatedParts.find((p) => p.status !== "done")?.id ?? null);
    const finalParts = updatedParts.map((part) =>
      nextFocus && part.id === nextFocus && part.status === "todo" ? { ...part, status: "coaching" as const } : part,
    );
    state.ideaMap = { ...state.ideaMap, parts: finalParts, focusPartId: nextFocus };
    const partWords = countWords(parsed.data.french);
    const totalWords = totalDraftWords(state.ideaMap);
    emit({ type: "idea_map", ideaMap: state.ideaMap, sessionStatus: state.sessionStatus, totalDraftWords: totalWords });
    return JSON.stringify({
      ok: true,
      partWords,
      totalDraftWords: totalWords,
      wordTarget: state.ideaMap.taskCheck.wordTarget,
      nextFocusPartId: nextFocus,
      allPartsDone: finalParts.every((p) => p.status === "done"),
    });
  }

  if (name === "finish_coaching") {
    const parsed = FinishCoachingArgsSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return JSON.stringify({ ok: false, error: "Invalid arguments" });
    }
    if (!state.ideaMap) {
      return JSON.stringify({ ok: false, error: "Cannot finish without an IdeaMap." });
    }
    const missing = state.ideaMap.parts.filter((p) => !p.draft?.trim()).map((p) => p.id);
    if (missing.length > 0) {
      return JSON.stringify({
        ok: false,
        error: `Parts still missing a locked draft: ${missing.join(", ")}. Lock them first.`,
      });
    }
    const totalWords = totalDraftWords(state.ideaMap);
    state.sessionStatus = "completed";
    state.ideaMap = { ...state.ideaMap, focusPartId: null };
    emit({ type: "idea_map", ideaMap: state.ideaMap, sessionStatus: state.sessionStatus, totalDraftWords: totalWords });
    return JSON.stringify({
      ok: true,
      totalDraftWords: totalWords,
      inOfficialRange: totalWords >= 60 && totalWords <= 120,
    });
  }

  return JSON.stringify({ ok: false, error: `Unknown tool: ${name}` });
}

/**
 * Runs one user turn of the writing coach agent loop (up to MAX_TOOL_ROUNDS tool rounds + final answer).
 * Calls `getChatAI(null)` because the session was already charged once at session creation;
 * callers MUST enforce feature/AI access and session turn caps before invoking this.
 */
export async function runWritingCoachTurn(params: {
  messages: ChatCompletionMessageParam[];
  state: CoachMutableState;
  signal: AbortSignal;
  emit: (event: CoachStreamEvent) => void;
}): Promise<CoachRunResult> {
  const { state, signal, emit } = params;
  const messages: ChatCompletionMessageParam[] = [...params.messages];
  // Budget was charged once when the session started; null still blocks guests in guard().
  const ai = await getChatAI(null);

  let finalAssistantText = "";

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const allowTools = round < MAX_TOOL_ROUNDS;
    if (!allowTools) {
      messages.push({
        role: "system",
        content: "Tool budget reached for this turn. Reply directly to the learner now in 3–5 concise lines.",
      });
    }

    const stream = await ai.chat.completions.create(
      {
        model: MODELS.tutor,
        ...TUTOR_REASONING,
        messages,
        max_tokens: 1000,
        stream: true,
        ...(allowTools
          ? { tools: COACH_TOOLS, tool_choice: "auto" as const, parallel_tool_calls: false }
          : { tool_choice: "none" as const }),
      },
      { signal },
    );

    let roundText = "";
    let finishReason: string | null = null;
    const toolCallsByIndex = new Map<number, PendingToolCall>();

    for await (const chunk of stream) {
      const choice = chunk.choices[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const delta = choice.delta;

      if (delta?.content) {
        roundText += delta.content;
        emit({ type: "delta", text: delta.content });
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          const existing = toolCallsByIndex.get(tc.index) ?? { id: "", name: "", arguments: "" };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.name += tc.function.name;
          if (tc.function?.arguments) existing.arguments += tc.function.arguments;
          toolCallsByIndex.set(tc.index, existing);
        }
      }
    }

    const pendingCalls = [...toolCallsByIndex.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, tc]) => tc)
      .filter((tc) => tc.name);

    // Guard against truncated tool calls when the model hits max_tokens.
    if (pendingCalls.length > 0 && finishReason === "length") {
      messages.push({
        role: "system",
        content: "Your previous tool call was cut off by the token limit. Keep the reply concise and answer the learner directly.",
      });
      continue;
    }

    if (pendingCalls.length === 0) {
      finalAssistantText += roundText;
      break;
    }

    // Record the assistant's tool_calls message, execute each tool, and loop.
    messages.push({
      role: "assistant",
      content: roundText || null,
      tool_calls: pendingCalls.map((tc, i) => ({
        id: tc.id || `call_${round}_${i}`,
        type: "function" as const,
        function: { name: tc.name, arguments: tc.arguments },
      })),
    });

    for (let i = 0; i < pendingCalls.length; i++) {
      const tc = pendingCalls[i];
      const callId = tc.id || `call_${round}_${i}`;
      emit({ type: "tool_status", label: TOOL_LABELS[tc.name] ?? "Thinking…" });
      const result = executeTool(tc.name, tc.arguments, state, emit);
      messages.push({
        role: "tool",
        tool_call_id: callId,
        content: result,
      });
    }
  }

  return {
    assistantText: finalAssistantText.trim(),
    ideaMap: state.ideaMap,
    rawIdeas: state.rawIdeas,
    sessionStatus: state.sessionStatus,
  };
}
