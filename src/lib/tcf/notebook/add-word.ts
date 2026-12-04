import "server-only";

import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { documents, tcfNotes, userVocabulary, vocabularyGaps } from "@/lib/db/schema";
import { enrichEntryForUser } from "@/lib/vocabulary/enrich-entry";
import { dictionaryCard } from "./dictionary-card";
import { findVocabularyNoteByLemma } from "./queries";
import { reviveNoteForUser } from "./revive";

export type AddWordStatus = "added" | "revived" | "already";

/**
 * The dictionary's Add to notebook (notebook-cards spec §5.3): marks the word saved, starts its
 * full entry, and makes a vocabulary card from the stored look-up without an AI call. A word
 * that already has a card is left alone, or revived if its card was dismissed. The caller has
 * checked the member gate and written the learner's vocabulary row.
 */
export async function addWordCardForUser(userId: string, lemma: string, documentId: string | null): Promise<AddWordStatus> {
  const [word] = await db
    .update(userVocabulary)
    .set({ savedAt: new Date() })
    .where(and(eq(userVocabulary.userId, userId), eq(userVocabulary.lemma, lemma)))
    .returning({
      lemma: userVocabulary.lemma,
      translation: userVocabulary.translation,
      inContext: userVocabulary.inContext,
      sentenceContext: userVocabulary.sentenceContext,
      enrichedAt: userVocabulary.enrichedAt,
    });
  if (!word) throw new Error("Vocabulary entry not found");
  if (!word.enrichedAt) {
    // Enrich after the response is sent, as saving did before.
    after(async () => {
      try {
        await enrichEntryForUser(userId, word.lemma);
      } catch (err) {
        console.error(`enrich failed for "${word.lemma}":`, err);
      }
    });
  }

  const existing = await findVocabularyNoteByLemma(userId, word.lemma);
  if (existing && existing.status !== "dismissed") return "already";
  if (existing) {
    await reviveNoteForUser(userId, existing.id);
    return "revived";
  }

  const [ownDocument] = documentId
    ? await db
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
        .limit(1)
    : [];
  const [gap] = await db
    .select({ id: vocabularyGaps.id })
    .from(vocabularyGaps)
    .where(and(eq(vocabularyGaps.userId, userId), eq(vocabularyGaps.lemma, word.lemma), eq(vocabularyGaps.gapType, "recognition")))
    .limit(1);
  const card = dictionaryCard({
    lemma: word.lemma,
    gloss: word.translation ?? word.lemma,
    inContext: word.inContext,
    sentence: word.sentenceContext,
  });
  await db.insert(tcfNotes).values({
    userId,
    kind: "vocabulary",
    lemma: word.lemma,
    vocabularyGapId: gap?.id ?? null,
    topic: card.topic,
    point: card.point,
    front: card.front,
    back: card.back,
    sourceDocumentId: ownDocument?.id ?? null,
  });
  return "added";
}
