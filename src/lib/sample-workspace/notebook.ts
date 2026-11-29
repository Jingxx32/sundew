/**
 * Gives each new guest copies of the sample author's own TCF test 1 and 2 notebook
 * cards. Card text quotes exam sentences, so it is copied from the database at
 * guest creation and never written into the repository. Not "use server".
 */
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { GUEST_TCF_TEST_NUMBERS } from "@/lib/access/tcf-scope";
import type { Dbx } from "@/lib/account/delete";
import { tcfNotes, tcfQuestions, tcfSets, users } from "@/lib/db/schema";
import { explanationLocatorLabel } from "@/lib/tcf/parse-explanation";

export const SAMPLE_AUTHOR_EMAIL = "sample-author@example.com";

export type AuthorNote = Pick<
  typeof tcfNotes.$inferSelect,
  "kind" | "lemma" | "byEar" | "comprehensionTag" | "point" | "front" | "back" | "sourceLocator"
>;
export type NewTcfNote = typeof tcfNotes.$inferInsert;

const TEST_LOCATOR = new RegExp(`-T(${GUEST_TCF_TEST_NUMBERS.join("|")})-Q\\d+$`);

/** Pure: guest-test cards whose locator still resolves become fresh, due-now cards for `userId`. */
export function planSampleNotes(
  authorNotes: AuthorNote[],
  questionIdByLocator: Map<string, string>,
  userId: string,
  now: Date,
  newId: () => string,
): NewTcfNote[] {
  const planned: NewTcfNote[] = [];
  for (const n of authorNotes) {
    // Vocabulary cards need a gap row to appear in lists and review; guests have none.
    if (n.kind === "vocabulary") continue;
    if (!n.sourceLocator || !TEST_LOCATOR.test(n.sourceLocator)) continue;
    const questionId = questionIdByLocator.get(n.sourceLocator);
    if (!questionId) continue;
    planned.push({
      id: newId(),
      userId,
      kind: n.kind,
      lemma: n.lemma,
      byEar: n.byEar,
      comprehensionTag: n.comprehensionTag,
      point: n.point,
      front: n.front,
      back: n.back,
      sourceQuestionId: questionId,
      sourceLocator: n.sourceLocator,
      sourceMessageId: null,
      vocabularyGapId: null,
      status: "active",
      box: 1,
      dueAt: now,
      lastReviewedAt: null,
      createdAt: now,
    });
  }
  return planned;
}

/** Returns rows inserted. Never throws for a missing author or no cards. */
export async function seedSampleNotebook(userId: string, now: Date, tx: Dbx): Promise<number> {
  const [author] = await tx.select({ id: users.id }).from(users).where(eq(users.email, SAMPLE_AUTHOR_EMAIL)).limit(1);
  if (!author) {
    console.warn(`Sample notebook: no ${SAMPLE_AUTHOR_EMAIL} account; guests start with no cards.`);
    return 0;
  }
  const authorNotes = await tx
    .select({
      kind: tcfNotes.kind,
      lemma: tcfNotes.lemma,
      byEar: tcfNotes.byEar,
      comprehensionTag: tcfNotes.comprehensionTag,
      point: tcfNotes.point,
      front: tcfNotes.front,
      back: tcfNotes.back,
      sourceLocator: tcfNotes.sourceLocator,
    })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, author.id), eq(tcfNotes.status, "active")));
  if (!authorNotes.length) {
    console.warn("Sample notebook: the sample author has no active cards.");
    return 0;
  }
  const questions = await tx
    .select({ id: tcfQuestions.id, orderIndex: tcfQuestions.orderIndex, skill: tcfSets.skill, testNumber: tcfSets.testNumber })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfSets.id, tcfQuestions.setId))
    .where(inArray(tcfSets.testNumber, [...GUEST_TCF_TEST_NUMBERS]));
  const byLocator = new Map(
    questions.map((q) => [explanationLocatorLabel({ skill: q.skill, test: q.testNumber, question: q.orderIndex }), q.id]),
  );
  const rows = planSampleNotes(authorNotes, byLocator, userId, now, randomUUID);
  if (rows.length) await tx.insert(tcfNotes).values(rows);
  return rows.length;
}
