/**
 * Loads one learner's error rows for an essay and their earlier essays, and picks the
 * repeated mistakes. Not a server action: it takes a userId, so only server code that
 * has already checked the session (getRepeatedMistakes) may call it.
 */
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { errors, submissions } from "@/lib/db/schema";
import type { Dbx } from "@/lib/account/delete";
import { EARLIER_ESSAY_LIMIT, pickRepeatedMistakes, type RepeatedMistake } from "./repeated-mistakes";

export async function loadRepeatedMistakes(userId: string, submissionId: string, dbx: Dbx = db): Promise<RepeatedMistake[]> {
  const [current] = await dbx
    .select({ submittedAt: submissions.submittedAt })
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), eq(submissions.userId, userId)))
    .limit(1);
  if (!current) return [];

  const earlierIds = (
    await dbx
      .select({ id: submissions.id })
      .from(submissions)
      .where(and(eq(submissions.userId, userId), lt(submissions.submittedAt, current.submittedAt), eq(submissions.feedbackStatus, "ready")))
      .orderBy(desc(submissions.submittedAt))
      .limit(EARLIER_ESSAY_LIMIT)
  ).map((r) => r.id);
  if (earlierIds.length === 0) return [];

  const rows = await dbx
    .select({
      submissionId: errors.submissionId,
      subcategory: errors.subcategory,
      original: errors.original,
      correction: errors.correction,
      spanStart: errors.spanStart,
    })
    .from(errors)
    .where(and(eq(errors.userId, userId), inArray(errors.submissionId, [submissionId, ...earlierIds])));

  return pickRepeatedMistakes({ currentId: submissionId, earlierIds, rows });
}
