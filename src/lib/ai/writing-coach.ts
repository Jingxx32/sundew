import "server-only";

import { randomUUID } from "node:crypto";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import { COACH_REASONING, getChatAI, MODELS } from "./client";
import { articleWords, partsMissingFromArticle } from "@/lib/tcf-writing/coach/article";
import {
  FinishCoachingArgsSchema,
  SuggestSentenceArgsSchema,
  UpdateIdeaMapArgsSchema,
  type CoachArticleEntry,
  type CoachSessionStatus,
  type CoachStreamEvent,
  type CoachSuggestion,
  type IdeaMap,
} from "@/lib/tcf-writing/coach/schemas";

const MAX_TOOL_ROUNDS = 3;

const COACH_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "update_idea_map",
      description:
        "Create or update the learner's IdeaMap (the plan: parts, ideas, phrases, status, focus) after they share, add, drop, or reorder ideas. It never changes the learner's article.",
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
      name: "suggest_sentence",
      description:
        "Offer the learner's newly accepted French sentence(s) for a part, with your fix applied. The learner sees an 'Add to article' button and decides; this does not change the article.",
      parameters: {
        type: "object",
        properties: {
          partId: { type: "string" },
          french: {
            type: "string",
            description: "Only the newly accepted sentence(s), not sentences already in the article.",
          },
          partDone: {
            type: "boolean",
            description: "True when this sentence completes the part, so coaching moves on.",
          },
          nextFocusPartId: {
            type: ["string", "null"],
            description: "With partDone: the next part to coach (default: the next part not done), or null if all are done.",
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
        "Complete the coaching session once every part has an entry in the learner's article and every prompt requirement is covered, transitioning the learner to the rewrite box.",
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
  suggest_sentence: "Preparing your sentence…",
  finish_coaching: "Checking word count & wrapping up…",
};

export type CoachMutableState = {
  ideaMap: IdeaMap | null;
  rawIdeas: string;
  sessionStatus: CoachSessionStatus;
  /** Part IDs where the learner has already sent at least one message. */
  attemptedPartIds: Set<string>;
  /** The learner's article. Read-only here: only the learner's own actions change it. */
  article: readonly CoachArticleEntry[];
  /** Suggestions made during this turn, saved on the assistant message. */
  suggestions: CoachSuggestion[];
};

export type CoachRunResult = {
  assistantText: string;
  ideaMap: IdeaMap | null;
  rawIdeas: string;
  sessionStatus: CoachSessionStatus;
  suggestions: CoachSuggestion[];
};

function lengthReport(state: CoachMutableState) {
  const words = articleWords([...state.article]);
  const minTarget = state.ideaMap?.taskCheck.wordTarget[0] ?? 80;
  return { articleWords: words, wordsToTarget: Math.max(0, minTarget - words) };
}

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
    const ideaMap = parsed.data.ideaMap;
    state.ideaMap = { ...ideaMap, focusPartId: ideaMap.focusPartId || null };
    if (parsed.data.appendRawIdeas?.trim()) {
      const nextChunk = parsed.data.appendRawIdeas.trim();
      state.rawIdeas = state.rawIdeas ? `${state.rawIdeas}\n- ${nextChunk}` : nextChunk;
    }
    emit({ type: "idea_map", ideaMap: state.ideaMap, sessionStatus: state.sessionStatus });
    const plannedBudget = state.ideaMap.parts.reduce((s, p) => s + p.wordBudget, 0);
    return JSON.stringify({ ok: true, partCount: state.ideaMap.parts.length, plannedWordBudget: plannedBudget, ...lengthReport(state) });
  }

  if (name === "suggest_sentence") {
    const parsed = SuggestSentenceArgsSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return JSON.stringify({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid arguments" });
    }
    if (!state.ideaMap) {
      return JSON.stringify({ ok: false, error: "No IdeaMap exists yet. Call update_idea_map first." });
    }
    if (!state.ideaMap.parts.some((p) => p.id === parsed.data.partId)) {
      return JSON.stringify({ ok: false, error: `Unknown partId "${parsed.data.partId}".` });
    }
    if (!state.attemptedPartIds.has(parsed.data.partId)) {
      return JSON.stringify({
        ok: false,
        error: "The learner has not attempted this part yet. Let them write first before suggesting.",
      });
    }
    const suggestion: CoachSuggestion = { id: randomUUID(), partId: parsed.data.partId, french: parsed.data.french };
    state.suggestions.push(suggestion);
    emit({ type: "suggestion", suggestion });
    if (parsed.data.partDone) {
      // Progress lives in the plan only; the article changes when the learner adds the suggestion.
      const parts = state.ideaMap.parts.map((p) =>
        p.id === parsed.data.partId ? { ...p, status: "done" as const } : p,
      );
      const nextFocus =
        parsed.data.nextFocusPartId !== undefined
          ? parsed.data.nextFocusPartId || null
          : (parts.find((p) => p.status !== "done")?.id ?? null);
      state.ideaMap = {
        ...state.ideaMap,
        focusPartId: nextFocus,
        parts: parts.map((p) => (p.id === nextFocus && p.status === "todo" ? { ...p, status: "coaching" as const } : p)),
      };
      emit({ type: "idea_map", ideaMap: state.ideaMap, sessionStatus: state.sessionStatus });
    }
    return JSON.stringify({
      ok: true,
      suggested: true,
      note: "Not in the article until the learner adds it.",
      focusPartId: state.ideaMap.focusPartId,
      ...lengthReport(state),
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
    const missing = partsMissingFromArticle(state.ideaMap, [...state.article]);
    if (missing.length > 0) {
      return JSON.stringify({
        ok: false,
        error: `These parts have nothing in the learner's article yet: ${missing.join(", ")}. Ask the learner to add a sentence for them first.`,
      });
    }
    const { articleWords: words } = lengthReport(state);
    state.sessionStatus = "completed";
    state.ideaMap = { ...state.ideaMap, focusPartId: null };
    emit({ type: "idea_map", ideaMap: state.ideaMap, sessionStatus: state.sessionStatus });
    return JSON.stringify({
      ok: true,
      articleWords: words,
      inOfficialRange: words >= 60 && words <= 120,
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
        model: MODELS.coach,
        ...COACH_REASONING,
        messages,
        max_completion_tokens: 1000,
        stream: true,
        // OpenAI rejects tool_choice without tools, so the last round leaves both out.
        ...(allowTools ? { tools: COACH_TOOLS, tool_choice: "auto" as const, parallel_tool_calls: false } : {}),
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

    // Guard against truncated tool calls when the model hits max_completion_tokens.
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
    suggestions: state.suggestions,
  };
}
