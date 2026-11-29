import "server-only";

import { and, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { tcfQuestions, tcfSets } from "@/lib/db/schema";
import { AuthenticationError, requireUser, type AuthenticatedUser } from "@/lib/auth/session";
import { GUEST_TCF_TEST_NUMBERS, guestTcfSampleEnabled, tcfAccessFor } from "./tcf-scope";

export type TcfScope = { user: AuthenticatedUser; sampleOnly: boolean };

/** For TCF actions: the user and whether they are limited to the guest tests, or FEATURE_LOCKED. */
export async function requireTcfPractice(): Promise<TcfScope> {
  const user = await requireUser();
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  if (scope === "none") throw new AuthenticationError("FEATURE_LOCKED");
  return { user, sampleOnly: scope === "sample" };
}

/** Restricts a tcf_sets query to the guest tests; undefined (no filter) for members. */
export function sampleSetCondition(sampleOnly: boolean): SQL | undefined {
  return sampleOnly ? inArray(tcfSets.testNumber, [...GUEST_TCF_TEST_NUMBERS]) : undefined;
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
