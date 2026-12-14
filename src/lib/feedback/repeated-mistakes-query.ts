/**
 * Loads one learner's error rows for an essay and their earlier essays, and picks the
 * repeated mistakes. Not a server action: it takes a userId, so only server code that
 * has already checked the session (getRepeatedMistakes) may call it.
 */
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { errors, rules, submissions } from "@/lib/db/schema";
import type { Dbx } from "@/lib/account/delete";
import {
  EARLIER_ESSAY_LIMIT,
  pickRepeatedMistakes,
  type RepeatedMistake,
} from "./repeated-mistakes";

export type RepeatedMistakeWithRule = RepeatedMistake & {
  rule: { descriptionEn: string; examples: string[] } | null;
};

export async function loadRepeatedMistakes(
  userId: string,
  submissionId: string,
  dbx: Dbx = db,
): Promise<RepeatedMistakeWithRule[]> {
  const [current] = await dbx
    .select({ submittedAt: submissions.submittedAt })
    .from(submissions)
    .where(
      and(eq(submissions.id, submissionId), eq(submissions.userId, userId)),
    )
    .limit(1);
  if (!current) return [];

  const earlierIds = (
    await dbx
      .select({ id: submissions.id })
      .from(submissions)
      .where(
        and(
          eq(submissions.userId, userId),
          lt(submissions.submittedAt, current.submittedAt),
          eq(submissions.feedbackStatus, "ready"),
        ),
      )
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
    .where(
      and(
        eq(errors.userId, userId),
        inArray(errors.submissionId, [submissionId, ...earlierIds]),
      ),
    );

  const picked = pickRepeatedMistakes({
    currentId: submissionId,
    earlierIds,
    rows,
  });
  if (picked.length === 0) return [];

  const ruleRows = await dbx
    .select({
      id: rules.id,
      descriptionEn: rules.descriptionEn,
      examples: rules.examples,
    })
    .from(rules)
    .where(
      inArray(
        rules.id,
        picked.map((p) => p.subcategory),
      ),
    );
  const ruleById = new Map(ruleRows.map((r) => [r.id, r]));

  return picked.map((p) => {
    const rule = ruleById.get(p.subcategory);
    return {
      ...p,
      rule: rule
        ? {
            descriptionEn: rule.descriptionEn,
            examples: (rule.examples as string[] | null) ?? [],
          }
        : null,
    };
  });
}
