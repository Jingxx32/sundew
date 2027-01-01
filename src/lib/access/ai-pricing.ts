import type { AiBucket } from "./limits";

/** 1 USD = 1,000,000 microdollars; fits comfortably in a 32-bit Postgres integer up to ~$2,147. */
export const MICRODOLLARS_PER_USD = 1_000_000;

interface ChatModelRates {
  /** USD per 1M input tokens (same numeric value as microdollars per 1 token). */
  inputPerMillionUsd: number;
  /** USD per 1M output tokens (same numeric value as microdollars per 1 token). */
  outputPerMillionUsd: number;
}

const DEFAULT_CHAT_RATES: ChatModelRates = {
  inputPerMillionUsd: 1.0,
  outputPerMillionUsd: 3.0,
};

const MODEL_RATE_MATCHERS: Array<{ pattern: RegExp; rates: ChatModelRates }> = [
  // GPT-6 input is counted at the cache-write rate (1.25x plain input), the most a prompt token
  // can cost, because OpenAI caches long prompts automatically.
  { pattern: /gpt-6[\d.]*-luna/i, rates: { inputPerMillionUsd: 0.125, outputPerMillionUsd: 0.5 } },
  { pattern: /gpt-6[\d.]*-terra/i, rates: { inputPerMillionUsd: 1.25, outputPerMillionUsd: 5.0 } },
  { pattern: /gpt-6[\d.]*-sol/i, rates: { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10.0 } },
  { pattern: /gpt-6[\d.]*-astra/i, rates: { inputPerMillionUsd: 12.5, outputPerMillionUsd: 50.0 } },
  { pattern: /gpt-4o-mini/i, rates: { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 } },
  { pattern: /gpt-4o/i, rates: { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10.0 } },
];

/** Conservative fallback microdollar estimates when a provider omits `usage` (e.g. aborted stream). */
export const FALLBACK_CALL_MICRODOLLARS: Record<AiBucket, number> = {
  lookup: 1_000, // $0.001
  generate: 5_000, // $0.005
  tutor: 15_000, // $0.015
  coach: 20_000, // $0.020
  transcribe: 20_000, // $0.020
};

/**
 * Up-front atomic reservation per call before the upstream request starts, settled to actual
 * usage once the response finishes so concurrent requests cannot overshoot the $2 daily cap.
 */
export const RESERVE_CALL_MICRODOLLARS: Record<AiBucket, number> = {
  lookup: 5_000, // $0.005
  generate: 15_000, // $0.015
  tutor: 25_000, // $0.025
  coach: 25_000, // $0.025
  transcribe: 150_000, // $0.150 (overridden when file size is known)
};

/** Resolve input/output USD per 1M tokens for a chat model name. */
export function chatModelRates(model: string): ChatModelRates {
  for (const { pattern, rates } of MODEL_RATE_MATCHERS) {
    if (pattern.test(model)) return rates;
  }
  return DEFAULT_CHAT_RATES;
}

/**
 * Exact chat completion cost in microdollars, rounded up to at least 1 microdollar when tokens > 0.
 * Uses `Math.max(completionTokens, totalTokens - promptTokens)` so reasoning tokens reported in
 * `total_tokens` are never under-counted nor double-counted.
 */
export function chatCostMicrodollars(
  model: string,
  promptTokens: number,
  completionTokens: number,
  totalTokens?: number | null,
): number {
  const safeIn = Math.max(0, Number.isFinite(promptTokens) ? promptTokens : 0);
  const rawOut = Math.max(0, Number.isFinite(completionTokens) ? completionTokens : 0);
  const safeTotal = typeof totalTokens === "number" && Number.isFinite(totalTokens) ? Math.max(0, totalTokens) : 0;
  const safeOut = Math.max(rawOut, safeTotal > safeIn ? safeTotal - safeIn : 0);
  if (safeIn === 0 && safeOut === 0) return 0;
  const { inputPerMillionUsd, outputPerMillionUsd } = chatModelRates(model);
  return Math.max(1, Math.ceil(safeIn * inputPerMillionUsd + safeOut * outputPerMillionUsd));
}

/** OpenAI TTS cost in microdollars: tts-1 = $15/1M chars (15 µ$/char), tts-1-hd = $30/1M chars. */
export function ttsCostMicrodollars(model: string, charCount: number): number {
  const safeChars = Math.max(0, Number.isFinite(charCount) ? charCount : 0);
  if (safeChars === 0) return 0;
  const perCharMicrodollars = /hd/i.test(model) ? 30 : 15;
  return Math.max(1, Math.ceil(safeChars * perCharMicrodollars));
}

/** OpenAI Whisper cost in microdollars: $0.006/minute = 100 µ$/second. */
export function whisperCostMicrodollars(durationSeconds: number): number {
  const safeSeconds = Math.max(1, Number.isFinite(durationSeconds) ? Math.ceil(durationSeconds) : 60);
  return safeSeconds * 100;
}

/**
 * Azure Speech Pronunciation Assessment cost in microdollars: ~$1.20/hour (~334 µ$/second).
 * Input is 16kHz mono PCM16 WAV = 32,000 bytes/second (+ 44-byte WAV header).
 */
export function azureSpeechCostMicrodollars(wavBytes: number): number {
  const audioBytes = Math.max(0, wavBytes - 44);
  const seconds = Math.max(1, Math.ceil(audioBytes / 32_000));
  return seconds * 334;
}

/** UTC calendar day string (`YYYY-MM-DD`), used so the shared guest budget resets at 00:00 UTC. */
export function utcDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Shared rate-limit table key for the global guest daily AI spend pool (stored as `app:<key>`). */
export function guestAiBudgetKey(now = Date.now()): string {
  return `ai:guest:budget:${utcDateKey(now)}`;
}

/** Per-guest daily AI spend sub-cap key (stored as `app:<key>`), preventing one guest from draining the shared pool. */
export function guestUserAiBudgetKey(userId: string, now = Date.now()): string {
  return `ai:guest:user:${userId}:${utcDateKey(now)}`;
}
