/**
 * Gives each new guest copies of the sample author's own notebook cards on the free
 * TCF sets (G-1, G-2). Card text quotes exam sentences, so it is copied from the database at
 * guest creation and never written into the repository. Not "use server".
 */
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import type { Dbx } from "@/lib/account/delete";
import { tcfNotes, tcfQuestions, tcfSets, userVocabulary, users, vocabularyGaps } from "@/lib/db/schema";
import { dictionaryCard } from "@/lib/tcf/notebook/dictionary-card";
import { explanationLocatorLabel } from "@/lib/tcf/parse-explanation";

export const SAMPLE_AUTHOR_EMAIL = "sample-author@example.com";

export type AuthorNote = Pick<
  typeof tcfNotes.$inferSelect,
  "kind" | "lemma" | "byEar" | "comprehensionTag" | "topic" | "point" | "front" | "back" | "sourceLocator"
>;
export type NewTcfNote = typeof tcfNotes.$inferInsert;

/** Free-set locators, e.g. CO-G1-Q5 (see explanationLocatorLabel). */
const TEST_LOCATOR = /^C[OE]-G\d+-Q\d+$/;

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
      topic: n.topic,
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
      topic: tcfNotes.topic,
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
    .where(eq(tcfSets.free, true));
  const byLocator = new Map(
    questions.map((q) => [explanationLocatorLabel({ skill: q.skill, test: q.testNumber, free: true, question: q.orderIndex }), q.id]),
  );
  const rows = planSampleNotes(authorNotes, byLocator, userId, now, randomUUID);
  if (rows.length) await tx.insert(tcfNotes).values(rows);
  return rows.length;
}

/**
 * One vocabulary card per saved word already seeded for `userId`, so the reader shows them as
 * "In notebook" (notebook-cards spec §6.4). Runs whether or not the TCF sample is open: these
 * cards cost nothing and need no exam question. Returns rows inserted.
 */
export async function seedSampleWordCards(userId: string, now: Date, tx: Dbx): Promise<number> {
  const words = await tx
    .select({
      lemma: userVocabulary.lemma,
      translation: userVocabulary.translation,
      inContext: userVocabulary.inContext,
      sentenceContext: userVocabulary.sentenceContext,
    })
    .from(userVocabulary)
    .where(and(eq(userVocabulary.userId, userId), isNotNull(userVocabulary.savedAt)));
  if (!words.length) return 0;
  const gaps = await tx
    .select({ id: vocabularyGaps.id, lemma: vocabularyGaps.lemma })
    .from(vocabularyGaps)
    .where(and(eq(vocabularyGaps.userId, userId), eq(vocabularyGaps.gapType, "recognition")));
  const gapByLemma = new Map(gaps.map((g) => [g.lemma, g.id]));
  const rows: NewTcfNote[] = words.map((w) => {
    const card = dictionaryCard({ lemma: w.lemma, gloss: w.translation ?? w.lemma, inContext: w.inContext, sentence: w.sentenceContext });
    return {
      id: randomUUID(),
      userId,
      kind: "vocabulary",
      lemma: w.lemma,
      vocabularyGapId: gapByLemma.get(w.lemma) ?? null,
      topic: card.topic,
      point: card.point,
      front: card.front,
      back: card.back,
      dueAt: now,
      createdAt: now,
    };
  });
  await tx.insert(tcfNotes).values(rows);
  return rows.length;
}
