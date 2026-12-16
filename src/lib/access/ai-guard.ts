import "server-only";

import { AuthenticationError, getCurrentUser } from "@/lib/auth/session";
import { adjustCounter, consumeRateLimit, getCounterValue, peekRateLimit, tryReserveCounter } from "@/lib/auth/rate-limit";
import { UserFacingError, type UserErrorCode } from "@/lib/user-error";
import { guestAiBudgetKey, guestUserAiBudgetKey, RESERVE_CALL_MICRODOLLARS } from "./ai-pricing";
import { canUse } from "./features";
import {
  AI_DAILY_LIMITS,
  AI_LIMIT_WINDOW_S,
  guestAiDailyBudgetMicrodollars,
  guestAiPerUserDailyBudgetMicrodollars,
  type AiBucket,
} from "./limits";

const aiLimitKey = (bucket: AiBucket, userId: string) => `ai:${bucket}:${userId}`;

export interface GuestSpendLease {
  /** Adjusts the reserved amount to `actualMicrodollars` (pass 0 to refund on pre-billing failure). */
  settle: (actualMicrodollars: number) => Promise<void>;
}

/**
 * Checks both the per-guest daily sub-cap ($0.50) and the global shared guest daily cap ($2.00).
 * Returns `null` when allowed, or the specific `UserErrorCode` when either limit is exceeded.
 */
async function checkGuestDailyBudget(userId: string, neededMicrodollars = 1): Promise<UserErrorCode | null> {
  const needed = Math.max(1, neededMicrodollars);
  const perUserLimit = guestAiPerUserDailyBudgetMicrodollars();
  const globalLimit = guestAiDailyBudgetMicrodollars();
  if (perUserLimit <= 0) return "GUEST_USER_AI_DAILY_LIMIT";
  if (globalLimit <= 0) return "GUEST_AI_DAILY_LIMIT";

  const now = Date.now();
  const [userSpent, globalSpent] = await Promise.all([
    getCounterValue(guestUserAiBudgetKey(userId, now)),
    getCounterValue(guestAiBudgetKey(now)),
  ]);
  if (userSpent + needed > perUserLimit) return "GUEST_USER_AI_DAILY_LIMIT";
  if (globalSpent + needed > globalLimit) return "GUEST_AI_DAILY_LIMIT";
  return null;
}

/**
 * Atomically reserves `reserveMicrodollars` against BOTH the caller's per-guest daily sub-cap
 * ($0.50) and the global shared guest UTC-day pool ($2.00) before an upstream AI/speech call starts.
 * If the global reservation fails after the per-guest reservation succeeded, the per-guest
 * reservation is immediately refunded.
 */
export async function reserveGuestAiSpend(reserveMicrodollars: number): Promise<GuestSpendLease> {
  const user = await getCurrentUser();
  const reserved = Math.max(1, Math.ceil(reserveMicrodollars));
  const perUserLimit = guestAiPerUserDailyBudgetMicrodollars();
  const globalLimit = guestAiDailyBudgetMicrodollars();
  const now = Date.now();
  const globalKey = guestAiBudgetKey(now);
  const userKey = user?.access === "guest" ? guestUserAiBudgetKey(user.id, now) : null;

  if (userKey) {
    if (!(await tryReserveCounter(userKey, reserved, perUserLimit, now))) {
      throw new UserFacingError("GUEST_USER_AI_DAILY_LIMIT");
    }
  }
  if (!(await tryReserveCounter(globalKey, reserved, globalLimit, now))) {
    if (userKey) {
      await adjustCounter(userKey, -reserved, now).catch(() => undefined);
    }
    throw new UserFacingError("GUEST_AI_DAILY_LIMIT");
  }

  let settled = false;
  return {
    async settle(actualMicrodollars: number) {
      if (settled) return;
      settled = true;
      const actual = Math.max(0, Math.ceil(actualMicrodollars));
      const delta = actual - reserved;
      if (delta === 0) return;
      try {
        await Promise.all([
          adjustCounter(globalKey, delta),
          userKey ? adjustCounter(userKey, delta) : Promise.resolve(),
        ]);
      } catch (err) {
        console.warn("[guest-ai-budget] failed to settle spend:", err instanceof Error ? err.message : err);
      }
    },
  };
}

/**
 * Last line of defence, run on every paid AI call:
 * - Guests must fit within both their per-guest daily limit ($0.50) and the shared global pool ($2.00).
 * - Members count against their per-account daily call limits.
 * - Admins are not limited.
 */
export async function assertAiAllowed(bucket?: AiBucket): Promise<{ isGuest: boolean }> {
  const user = await getCurrentUser();
  if (user && canUse(user.access, "ai") !== true) throw new AuthenticationError("FEATURE_LOCKED");
  if (user?.access === "guest") {
    const needed = bucket ? RESERVE_CALL_MICRODOLLARS[bucket] : 1;
    const exceeded = await checkGuestDailyBudget(user.id, needed);
    if (exceeded) throw new UserFacingError(exceeded);
    return { isGuest: true };
  }
  if (!bucket || user?.access !== "full") return { isGuest: false };
  if (!(await consumeRateLimit(aiLimitKey(bucket, user.id), AI_LIMIT_WINDOW_S, AI_DAILY_LIMITS[bucket]))) {
    throw new UserFacingError("AI_DAILY_LIMIT");
  }
  return { isGuest: false };
}

/**
 * Up-front check for actions that save work or swallow AI failures: refuse before anything is
 * written, with a message the caller understands. Does not count a call.
 */
export async function assertAiBudget(...buckets: AiBucket[]): Promise<void> {
  const user = await getCurrentUser();
  if (user?.access === "guest") {
    if (canUse(user.access, "ai") !== true) throw new AuthenticationError("FEATURE_LOCKED");
    const needed = buckets.reduce((sum, b) => sum + RESERVE_CALL_MICRODOLLARS[b], 0) || 1;
    const exceeded = await checkGuestDailyBudget(user.id, needed);
    if (exceeded) throw new UserFacingError(exceeded);
    return;
  }
  if (user?.access !== "full") return;
  for (const bucket of buckets) {
    if (!(await peekRateLimit(aiLimitKey(bucket, user.id), AI_LIMIT_WINDOW_S, AI_DAILY_LIMITS[bucket]))) {
      throw new UserFacingError("AI_DAILY_LIMIT");
    }
  }
}

/**
 * Whether the caller has enough budget left today for `calls` calls in `bucket`, for actions
 * that run several AI calls at once and must not start a job they cannot finish. Admins are
 * not limited.
 */
export async function hasAiBudget(bucket: AiBucket, calls: number): Promise<boolean> {
  const user = await getCurrentUser();
  if (user?.access === "guest") {
    if (canUse(user.access, "ai") !== true) return false;
    const exceeded = await checkGuestDailyBudget(user.id, Math.max(1, calls) * RESERVE_CALL_MICRODOLLARS[bucket]);
    return exceeded === null;
  }
  if (user?.access !== "full") return true;
  return peekRateLimit(aiLimitKey(bucket, user.id), AI_LIMIT_WINDOW_S, AI_DAILY_LIMITS[bucket] - (calls - 1));
}
