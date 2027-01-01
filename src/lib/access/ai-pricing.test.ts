import assert from "node:assert/strict";
import test from "node:test";
import {
  azureSpeechCostMicrodollars,
  chatCostMicrodollars,
  FALLBACK_CALL_MICRODOLLARS,
  guestAiBudgetKey,
  guestUserAiBudgetKey,
  MICRODOLLARS_PER_USD,
  RESERVE_CALL_MICRODOLLARS,
  ttsCostMicrodollars,
  utcDateKey,
  whisperCostMicrodollars,
} from "./ai-pricing";
import {
  AI_DAILY_LIMITS,
  guestAiDailyBudgetMicrodollars,
  guestAiPerUserDailyBudgetMicrodollars,
  type AiBucket,
} from "./limits";

test("guest daily AI budgets default to $2 global and $0.50 per guest, and accept env overrides", () => {
  assert.equal(guestAiDailyBudgetMicrodollars({}), 2 * MICRODOLLARS_PER_USD);
  assert.equal(guestAiDailyBudgetMicrodollars({ GUEST_AI_DAILY_BUDGET_USD: "5" }), 5 * MICRODOLLARS_PER_USD);
  assert.equal(guestAiDailyBudgetMicrodollars({ GUEST_AI_DAILY_BUDGET_USD: "0.5" }), 500_000);
  assert.equal(guestAiDailyBudgetMicrodollars({ GUEST_AI_DAILY_BUDGET_USD: "0" }), 0);
  assert.equal(guestAiDailyBudgetMicrodollars({ GUEST_AI_DAILY_BUDGET_USD: "invalid" }), 2 * MICRODOLLARS_PER_USD);
  assert.equal(guestAiDailyBudgetMicrodollars({ GUEST_AI_DAILY_BUDGET_USD: "-1" }), 2 * MICRODOLLARS_PER_USD);

  assert.equal(guestAiPerUserDailyBudgetMicrodollars({}), 500_000);
  assert.equal(guestAiPerUserDailyBudgetMicrodollars({ GUEST_AI_PER_USER_DAILY_BUDGET_USD: "0.25" }), 250_000);
  assert.equal(guestAiPerUserDailyBudgetMicrodollars({ GUEST_AI_PER_USER_DAILY_BUDGET_USD: "0" }), 0);
  assert.equal(guestAiPerUserDailyBudgetMicrodollars({ GUEST_AI_PER_USER_DAILY_BUDGET_USD: "bad" }), 500_000);
});

test("guest AI budget keys roll over at UTC midnight", () => {
  const beforeMidnight = Date.UTC(2026, 11, 16, 23, 59, 59);
  const afterMidnight = Date.UTC(2026, 11, 17, 0, 0, 0);
  assert.equal(utcDateKey(beforeMidnight), "2026-12-16");
  assert.equal(utcDateKey(afterMidnight), "2026-12-17");
  assert.equal(guestAiBudgetKey(beforeMidnight), "ai:guest:budget:2026-12-16");
  assert.equal(guestAiBudgetKey(afterMidnight), "ai:guest:budget:2026-12-17");
  assert.equal(guestUserAiBudgetKey("u1", beforeMidnight), "ai:guest:user:u1:2026-12-16");
  assert.equal(guestUserAiBudgetKey("u1", afterMidnight), "ai:guest:user:u1:2026-12-17");
});

test("chat cost calculation scales with model pricing and token counts", () => {
  // GPT-6 Luna: $0.125/1M in, $0.50/1M out => 1000 in + 500 out = 125 + 250 = 375 µ$
  assert.equal(chatCostMicrodollars("gpt-6-luna", 1000, 500), 375);
  // GPT-6.1 Terra: $1.25/1M in, $5.00/1M out => 1000 in + 400 out = 1250 + 2000 = 3250 µ$
  assert.equal(chatCostMicrodollars("gpt-6.1-terra", 1000, 400), 3250);
  // GPT-6 Sol: $2.50/1M in, $10.00/1M out => 1000 in + 400 out = 2500 + 4000 = 6500 µ$
  assert.equal(chatCostMicrodollars("gpt-6-sol", 1000, 400), 6500);
  // Zero tokens => 0
  assert.equal(chatCostMicrodollars("gpt-6.1-terra", 0, 0), 0);
  // Reasoning tokens included in total_tokens: neither under-counted nor double-counted
  assert.equal(chatCostMicrodollars("gpt-6.1-terra", 1000, 400, 1400), 3250);
  assert.equal(chatCostMicrodollars("gpt-6.1-terra", 1000, 200, 1400), 3250);
});

test("up-front reservations always cover fallback call estimates", () => {
  for (const bucket of Object.keys(AI_DAILY_LIMITS) as AiBucket[]) {
    assert.ok(RESERVE_CALL_MICRODOLLARS[bucket] >= FALLBACK_CALL_MICRODOLLARS[bucket], bucket);
  }
});

test("audio and speech cost calculations return positive microdollars", () => {
  // tts-1: $15/1M chars => 100 chars = 1500 µ$ ($0.0015)
  assert.equal(ttsCostMicrodollars("tts-1", 100), 1500);
  assert.equal(ttsCostMicrodollars("tts-1-hd", 100), 3000);
  // whisper-1: $0.006/min => 60s = 6000 µ$
  assert.equal(whisperCostMicrodollars(60), 6000);
  // Azure Speech: 16kHz mono PCM16 = 32,000 bytes/sec; 10s WAV = 320,044 bytes => 10 * 334 = 3340 µ$
  assert.equal(azureSpeechCostMicrodollars(320_044), 3340);
});
