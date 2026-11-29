import "server-only";

import { eq, type SQL } from "drizzle-orm";
import { tcfSets } from "@/lib/db/schema";
import { AuthenticationError, requireUser, type AuthenticatedUser } from "@/lib/auth/session";
import { GUEST_TCF_TEST_NUMBER, guestTcfSampleEnabled, tcfAccessFor } from "./tcf-scope";

export type TcfScope = { user: AuthenticatedUser; sampleOnly: boolean };

/** For TCF actions: the user and whether they are limited to test 1, or FEATURE_LOCKED. */
export async function requireTcfPractice(): Promise<TcfScope> {
  const user = await requireUser();
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  if (scope === "none") throw new AuthenticationError("FEATURE_LOCKED");
  return { user, sampleOnly: scope === "sample" };
}

/** Restricts a tcf_sets query to the guest test; undefined (no filter) for members. */
export function sampleSetCondition(sampleOnly: boolean): SQL | undefined {
  return sampleOnly ? eq(tcfSets.testNumber, GUEST_TCF_TEST_NUMBER) : undefined;
}
