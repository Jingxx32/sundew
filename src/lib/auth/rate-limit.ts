import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { rateLimits } from "@/lib/db/schema";

/**
 * Fixed-window counter for app endpoints Better Auth does not cover, stored in
 * its rate_limits table under an "app:" key. Returns true when allowed.
 */
export async function consumeRateLimit(key: string, windowSeconds: number, max: number, now = Date.now()): Promise<boolean> {
  const windowStart = now - windowSeconds * 1000;
  const [row] = await db
    .insert(rateLimits)
    .values({ key: `app:${key}`, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.lastRequest} < ${windowStart} then 1 else ${rateLimits.count} + 1 end`,
        lastRequest: sql`case when ${rateLimits.lastRequest} < ${windowStart} then ${now} else ${rateLimits.lastRequest} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count <= max;
}

/** Whether `key` has calls left in its current window, without counting one. */
export async function peekRateLimit(key: string, windowSeconds: number, max: number, now = Date.now()): Promise<boolean> {
  const [row] = await db
    .select({ count: rateLimits.count, lastRequest: rateLimits.lastRequest })
    .from(rateLimits)
    .where(eq(rateLimits.key, `app:${key}`))
    .limit(1);
  return !row || row.lastRequest < now - windowSeconds * 1000 || row.count < max;
}

/** Current accumulated integer value for an `app:<key>` counter, or 0 if unset. */
export async function getCounterValue(key: string): Promise<number> {
  const [row] = await db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(eq(rateLimits.key, `app:${key}`))
    .limit(1);
  return row?.count ?? 0;
}

/** Atomically adds `delta` (> 0) to an `app:<key>` counter and returns the new total. */
export async function incrementCounter(key: string, delta: number, now = Date.now()): Promise<number> {
  const amount = Math.max(0, Math.ceil(delta));
  if (amount === 0) return getCounterValue(key);
  const [row] = await db
    .insert(rateLimits)
    .values({ key: `app:${key}`, count: amount, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`${rateLimits.count} + ${amount}`,
        lastRequest: now,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count;
}

/**
 * Atomically reserves `amount` against `limit` in a single Postgres statement.
 * Returns `true` iff `count + amount <= limit` (and increments `count` by `amount`);
 * returns `false` without modifying `count` when the reservation would exceed `limit`.
 */
export async function tryReserveCounter(
  key: string,
  amount: number,
  limit: number,
  now = Date.now(),
): Promise<boolean> {
  const reserve = Math.max(1, Math.ceil(amount));
  if (limit <= 0 || reserve > limit) return false;
  const appKey = `app:${key}`;
  const rows = await db.execute<{ count: number }>(sql`
    insert into ${rateLimits} (key, count, last_request)
    values (${appKey}, ${reserve}, ${now})
    on conflict (key) do update
      set count = ${rateLimits.count} + ${reserve},
          last_request = ${now}
      where ${rateLimits.count} + ${reserve} <= ${limit}
    returning count
  `);
  return rows.length > 0;
}

/**
 * Atomically adjusts an existing `app:<key>` counter by `delta` (negative refunds unused
 * reservation, positive adds extra usage), clamped at 0.
 */
export async function adjustCounter(key: string, delta: number, now = Date.now()): Promise<void> {
  const rounded = Math.trunc(delta);
  if (rounded === 0) return;
  const appKey = `app:${key}`;
  await db
    .update(rateLimits)
    .set({
      count: sql`greatest(0, ${rateLimits.count} + ${rounded})`,
      lastRequest: now,
    })
    .where(eq(rateLimits.key, appKey));
}
