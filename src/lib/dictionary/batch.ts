/** Request and result lines for Nebius batch inference (OpenAI batch format). Pure. */
import { REASONING } from "../ai/client";
import { buildFillMessages, FILL_MAX_TOKENS, FILL_RESPONSE_FORMAT } from "./ai-fill";
import type { DictSense } from "./types";

export function batchRequestLine(
  entry: { id: string; lemma: string; pos: string; gender: string | null; senses: DictSense[] },
  model: string,
): string {
  return JSON.stringify({
    custom_id: entry.id,
    method: "POST",
    url: "/v1/chat/completions",
    body: {
      model,
      ...REASONING,
      messages: buildFillMessages(entry),
      response_format: FILL_RESPONSE_FORMAT,
      max_tokens: FILL_MAX_TOKENS,
      temperature: 0.4,
    },
  });
}

export type BatchResult =
  | { id: string; content: string; promptTokens: number; completionTokens: number }
  | { id: string; error: string };

type RawResult = {
  custom_id: string;
  response?: {
    status_code?: number;
    body?: { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } };
  } | null;
  error?: { message?: string } | null;
};

export function readBatchResultLine(line: string): BatchResult {
  const r = JSON.parse(line) as RawResult;
  if (r.error) return { id: r.custom_id, error: r.error.message ?? "error" };
  const body = r.response?.body;
  const content = body?.choices?.[0]?.message?.content;
  if (!body || body.error || typeof content !== "string") return { id: r.custom_id, error: body?.error?.message ?? `status ${r.response?.status_code ?? "?"}` };
  return { id: r.custom_id, content, promptTokens: body.usage?.prompt_tokens ?? 0, completionTokens: body.usage?.completion_tokens ?? 0 };
}
