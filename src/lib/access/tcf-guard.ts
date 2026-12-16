import "server-only";

import { and, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { tcfQuestions, tcfSets, tcfWritingSets } from "@/lib/db/schema";
import { AuthenticationError, requireUser, type AuthenticatedUser } from "@/lib/auth/session";
import { guestTcfSampleEnabled, tcfAccessFor } from "./tcf-scope";

export type TcfScope = { user: AuthenticatedUser; sampleOnly: boolean };

/** For TCF actions: the user and whether they are limited to the guest tests, or FEATURE_LOCKED. */
export async function requireTcfPractice(): Promise<TcfScope> {
  const user = await requireUser();
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  if (scope === "none") throw new AuthenticationError("FEATURE_LOCKED");
  return { user, sampleOnly: scope === "sample" };
}

/** Restricts a tcf_sets query to the free sets; undefined (no filter) for members. */
export function sampleSetCondition(sampleOnly: boolean): SQL | undefined {
  return sampleOnly ? eq(tcfSets.free, true) : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * For TCF writes: refuses (FEATURE_LOCKED) any question outside a sample-only caller's
 * tests. Unknown ids are refused the same way, so the error never confirms a row exists.
 */
export async function assertTcfQuestionsInScope(sampleOnly: boolean, questionIds: readonly string[]): Promise<void> {
  if (!sampleOnly) return;
  const ids = [...new Set(questionIds)];
  if (ids.length === 0) return;
  // A malformed id would make Postgres throw; refuse it like any other unknown id.
  if (ids.some((id) => !UUID.test(id))) throw new AuthenticationError("FEATURE_LOCKED");
  const rows = await db
    .select({ id: tcfQuestions.id })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(inArray(tcfQuestions.id, ids), sampleSetCondition(true)));
  if (rows.length !== ids.length) throw new AuthenticationError("FEATURE_LOCKED");
}

/**
 * For TCF writing coach / task actions: refuses (FEATURE_LOCKED) any writing task outside
 * a sample-only caller's free writing sets.
 */
export async function assertTcfWritingTaskInScope(sampleOnly: boolean, taskId: string): Promise<void> {
  if (!sampleOnly) return;
  if (!UUID.test(taskId)) throw new AuthenticationError("FEATURE_LOCKED");
  const sets = await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.free, true));
  const allowed = new Set(sets.flatMap((set) => [set.task1Id, set.task2Id, set.task3Id]));
  if (!allowed.has(taskId)) throw new AuthenticationError("FEATURE_LOCKED");
}
