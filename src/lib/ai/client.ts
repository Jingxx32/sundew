import OpenAI from "openai";
import type { ReasoningEffort } from "openai/resources/shared";
import type { GuestSpendLease } from "@/lib/access/ai-guard";
import {
  chatCostMicrodollars,
  FALLBACK_CALL_MICRODOLLARS,
  RESERVE_CALL_MICRODOLLARS,
  ttsCostMicrodollars,
  whisperCostMicrodollars,
} from "@/lib/access/ai-pricing";
import type { AiBucket } from "@/lib/access/limits";

let chatClient: OpenAI | undefined;
let audioClient: OpenAI | undefined;

const NEBIUS_BASE_URL = "https://api.tokenfactory.nebius.com/v1/";

type GuestReserveFn = (reserveMicrodollars: number) => Promise<GuestSpendLease>;

type UsagePayload = {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
};

/**
 * Inside the Next.js server (NEXT_RUNTIME is set) every call first checks the
 * caller's AI budget (shared daily USD pool for guests, per-user bucket limit
 * for members; admins are unlimited). Scripts run outside Next and skip the
 * check — they cannot load the server-only session module.
 */
async function guard(bucket: AiBucket | null): Promise<{ isGuest: boolean; reserveSpend: GuestReserveFn | null }> {
  if (process.env.NEXT_RUNTIME) {
    const { assertAiAllowed, reserveGuestAiSpend } = await import("@/lib/access/ai-guard");
    const { isGuest } = await assertAiAllowed(bucket ?? undefined);
    return { isGuest, reserveSpend: isGuest ? reserveGuestAiSpend : null };
  }
  return { isGuest: false, reserveSpend: null };
}

/**
 * Wraps an OpenAI SDK instance for guest callers so every chat completion (streaming or not,
 * including multi-round tool loops), TTS call, and Whisper transcription atomically reserves
 * budget before starting and settles to actual dollar cost when done.
 */
export function meterGuestClient(client: OpenAI, bucket: AiBucket | null, reserveSpend: GuestReserveFn): OpenAI {
  const effectiveBucket: AiBucket = bucket ?? "coach";
  const reserveMicrodollars = RESERVE_CALL_MICRODOLLARS[effectiveBucket];
  const fallbackMicrodollars = FALLBACK_CALL_MICRODOLLARS[effectiveBucket];

  const computeChatActual = (model: string, usage: UsagePayload | null | undefined): number => {
    if (
      usage &&
      (typeof usage.prompt_tokens === "number" ||
        typeof usage.completion_tokens === "number" ||
        typeof usage.total_tokens === "number")
    ) {
      const cost = chatCostMicrodollars(
        model,
        usage.prompt_tokens ?? 0,
        usage.completion_tokens ?? 0,
        usage.total_tokens,
      );
      return cost > 0 ? cost : fallbackMicrodollars;
    }
    return fallbackMicrodollars;
  };

  const completions = new Proxy(client.chat.completions, {
    get(target, prop, receiver) {
      if (prop === "create") {
        return async (body: Record<string, unknown>, options?: unknown) => {
          const model = typeof body?.model === "string" ? body.model : "";
          const isStream = body?.stream === true;
          const lease = await reserveSpend(reserveMicrodollars);
          const nextBody = isStream
            ? {
                ...body,
                stream_options: {
                  ...((body.stream_options as Record<string, unknown> | undefined) ?? {}),
                  include_usage: true,
                },
              }
            : body;
          let result: unknown;
          try {
            result = await (target.create as (...args: unknown[]) => Promise<unknown>).call(target, nextBody, options);
          } catch (err) {
            await lease.settle(0);
            throw err;
          }
          if (isStream && result && typeof (result as AsyncIterable<unknown>)[Symbol.asyncIterator] === "function") {
            const upstream = result as AsyncIterable<{ model?: string; usage?: UsagePayload | null }>;
            return (async function* () {
              let seenModel = model;
              let seenUsage: UsagePayload | null | undefined;
              let sawAnyChunk = false;
              try {
                for await (const chunk of upstream) {
                  sawAnyChunk = true;
                  if (chunk?.model) seenModel = chunk.model;
                  if (chunk?.usage) seenUsage = chunk.usage;
                  yield chunk;
                }
              } finally {
                await lease.settle(
                  seenUsage ? computeChatActual(seenModel, seenUsage) : sawAnyChunk ? fallbackMicrodollars : 0,
                );
              }
            })();
          }
          const completion = result as { model?: string; usage?: UsagePayload | null } | null;
          await lease.settle(computeChatActual(completion?.model ?? model, completion?.usage));
          return result;
        };
      }
      if (prop === "parse") {
        return async (body: Record<string, unknown>, options?: unknown) => {
          const model = typeof body?.model === "string" ? body.model : "";
          const lease = await reserveSpend(reserveMicrodollars);
          let result: unknown;
          try {
            result = await (target.parse as (...args: unknown[]) => Promise<unknown>).call(target, body, options);
          } catch (err) {
            await lease.settle(0);
            throw err;
          }
          const completion = result as { model?: string; usage?: UsagePayload | null } | null;
          await lease.settle(computeChatActual(completion?.model ?? model, completion?.usage));
          return result;
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const chat = new Proxy(client.chat, {
    get(target, prop, receiver) {
      if (prop === "completions") return completions;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const speech = new Proxy(client.audio.speech, {
    get(target, prop, receiver) {
      if (prop === "create") {
        return async (body: { model?: string; input?: string }, options?: unknown) => {
          const exactCost = ttsCostMicrodollars(body?.model ?? "tts-1", body?.input?.length ?? 0) || fallbackMicrodollars;
          const lease = await reserveSpend(exactCost);
          try {
            const result = await (target.create as (...args: unknown[]) => Promise<unknown>).call(target, body, options);
            await lease.settle(exactCost);
            return result;
          } catch (err) {
            await lease.settle(0);
            throw err;
          }
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const transcriptions = new Proxy(client.audio.transcriptions, {
    get(target, prop, receiver) {
      if (prop === "create") {
        return async (body: { file?: { size?: number } }, options?: unknown) => {
          const fileSize = typeof body?.file?.size === "number" ? body.file.size : 0;
          // ~12 KB/s conservative duration estimate for up-front reservation, settled to real duration after.
          const reserveEstimate =
            fileSize > 0 ? whisperCostMicrodollars(Math.max(15, fileSize / 12_000)) : reserveMicrodollars;
          const lease = await reserveSpend(reserveEstimate);
          try {
            const result = await (target.create as (...args: unknown[]) => Promise<unknown>).call(target, body, options);
            const duration = (result as { duration?: number } | null)?.duration;
            const actualSeconds =
              typeof duration === "number" && duration > 0 ? duration : Math.max(10, fileSize / 16_000);
            await lease.settle(whisperCostMicrodollars(actualSeconds));
            return result;
          } catch (err) {
            await lease.settle(0);
            throw err;
          }
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const audio = new Proxy(client.audio, {
    get(target, prop, receiver) {
      if (prop === "speech") return speech;
      if (prop === "transcriptions") return transcriptions;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "chat") return chat;
      if (prop === "audio") return audio;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * Text and image chat completions, served by Nebius Token Factory through its
 * OpenAI-compatible API. The SDK is created only when an AI action runs, so
 * `next build` never needs the key. Pass `REASONING` with every request.
 */
export async function getChatAI(bucket: AiBucket | null): Promise<OpenAI> {
  const { isGuest, reserveSpend } = await guard(bucket);
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) {
    throw new Error("NEBIUS_API_KEY is not configured.");
  }

  chatClient ??= new OpenAI({ apiKey, baseURL: NEBIUS_BASE_URL });
  return isGuest && reserveSpend ? meterGuestClient(chatClient, bucket, reserveSpend) : chatClient;
}

/**
 * Audio only — Whisper transcription and text-to-speech. Nebius has no audio
 * endpoints, so these stay on OpenAI.
 */
export async function getOpenAI(bucket: AiBucket | null): Promise<OpenAI> {
  const { isGuest, reserveSpend } = await guard(bucket);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  audioClient ??= new OpenAI({ apiKey });
  return isGuest && reserveSpend ? meterGuestClient(audioClient, bucket, reserveSpend) : audioClient;
}

/**
 * Two tiers (2026-12-20). Lookups and bulk vocabulary enrichment stay on DeepSeek V4.1 Flash
 * (fast tier, about one second per lookup). Writing-sized work — task generation, writing and
 * speaking feedback, speaking scripts and the speaking partner — uses Kimi K3.1 Pro, the model
 * the tutor already trusted for French grammar: about 4–7× the cost per token and about half
 * the streaming speed (≈150 vs ≈280 tok/s, measured 2026-12-20).
 */
const FAST_MODEL = "deepseek-ai/DeepSeek-V4.1-Flash-1017-fast";
const STRONG_MODEL = "moonshotai/Kimi-K3.1-Pro";
const DEFAULT_CHAT_MODELS = {
  LOOKUP: FAST_MODEL,
  ENRICH: FAST_MODEL,
  TASK: STRONG_MODEL,
  FEEDBACK: STRONG_MODEL,
  SPEAKING: STRONG_MODEL,
} as const;

/**
 * The tutor explains French grammar in its own words, where DeepSeek Flash kept slipping. Kimi
 * K3.1 Pro made no errors on 14 grammar questions in a six-model comparison (2026-12-04) at about
 * 5× the cost per answer. Only AI_MODEL_TUTOR overrides it, not AI_MODEL.
 */
const DEFAULT_TUTOR_MODEL = STRONG_MODEL;

const chatModel = (use: keyof typeof DEFAULT_CHAT_MODELS) =>
  process.env[`AI_MODEL_${use}`] ?? process.env.AI_MODEL ?? DEFAULT_CHAT_MODELS[use];

export const MODELS = {
  lookup: chatModel("LOOKUP"),
  task: chatModel("TASK"),
  feedback: chatModel("FEEDBACK"),
  enrich: chatModel("ENRICH"),
  transcribe: process.env.OPENAI_MODEL_TRANSCRIBE ?? "whisper-1",
  speaking: chatModel("SPEAKING"),
  tutor: process.env.AI_MODEL_TUTOR ?? DEFAULT_TUTOR_MODEL,
} as const;

/**
 * Thinking off by default: it made lookups take seconds without better output.
 * gpt-oss models reject "none"; set AI_REASONING_EFFORT=low for them.
 */
export const REASONING: { reasoning_effort: ReasoningEffort } = {
  reasoning_effort: (process.env.AI_REASONING_EFFORT as ReasoningEffort | undefined) ?? "none",
};

/**
 * The tutor thinks before it answers, unlike every other use: with thinking off its French
 * explanations had more errors (2026-12-04; "low" adds about 100–200 reasoning tokens per answer).
 * AI_REASONING_EFFORT_TUTOR overrides it.
 */
export const TUTOR_REASONING: { reasoning_effort: ReasoningEffort } = {
  reasoning_effort: (process.env.AI_REASONING_EFFORT_TUTOR as ReasoningEffort | undefined) ?? "low",
};
