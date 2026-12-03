"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { documents, tcfNotes, userVocabulary, vocabularyGaps } from "@/lib/db/schema";
import { requireFeature } from "@/lib/access/guard";
import { norm, resolveLemma } from "@/lib/vocabulary/helpers";
import { enrichEntryForUser } from "@/lib/vocabulary/enrich-entry";
import { dictionaryCard } from "@/lib/tcf/notebook/dictionary-card";
import { findVocabularyNoteByLemma } from "@/lib/tcf/notebook/queries";
import { reviveNoteForUser } from "@/lib/tcf/notebook/revive";

/**
 * The dictionary's Add to notebook (notebook-cards spec §5.3): marks the word saved, starts its
 * full entry, and makes a vocabulary card from the stored look-up without an AI call. A word
 * that already has a card is left alone, or revived if its card was dismissed. Members only.
 */
export async function addWordToNotebook(input: {
  lemma: string;
  documentId: string;
}): Promise<{ status: "added" | "revived" | "already" }> {
  const user = await requireFeature("notebook");
  const lemma = (await resolveLemma(user.id, input.lemma)) ?? norm(input.lemma);
  const [word] = await db
    .update(userVocabulary)
    .set({ savedAt: new Date() })
    .where(and(eq(userVocabulary.userId, user.id), eq(userVocabulary.lemma, lemma)))
    .returning({
      lemma: userVocabulary.lemma,
      translation: userVocabulary.translation,
      inContext: userVocabulary.inContext,
      sentenceContext: userVocabulary.sentenceContext,
      enrichedAt: userVocabulary.enrichedAt,
    });
  // The look-up creates the row before the popover shows a button.
  if (!word) throw new Error("Vocabulary entry not found");
  if (!word.enrichedAt) {
    // Enrich after the response is sent, as saving did before.
    after(async () => {
      try {
        await enrichEntryForUser(user.id, word.lemma);
      } catch (err) {
        console.error(`enrich failed for "${word.lemma}":`, err);
      }
    });
  }

  const existing = await findVocabularyNoteByLemma(user.id, word.lemma);
  let status: "added" | "revived" | "already";
  if (existing && existing.status !== "dismissed") {
    status = "already";
  } else if (existing) {
    await reviveNoteForUser(user.id, existing.id);
    status = "revived";
  } else {
    const [ownDocument] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, input.documentId), eq(documents.userId, user.id)))
      .limit(1);
    const [gap] = await db
      .select({ id: vocabularyGaps.id })
      .from(vocabularyGaps)
      .where(and(eq(vocabularyGaps.userId, user.id), eq(vocabularyGaps.lemma, word.lemma), eq(vocabularyGaps.gapType, "recognition")))
      .limit(1);
    const card = dictionaryCard({
      lemma: word.lemma,
      gloss: word.translation ?? word.lemma,
      inContext: word.inContext,
      sentence: word.sentenceContext,
    });
    await db.insert(tcfNotes).values({
      userId: user.id,
      kind: "vocabulary",
      lemma: word.lemma,
      vocabularyGapId: gap?.id ?? null,
      topic: card.topic,
      point: card.point,
      front: card.front,
      back: card.back,
      sourceDocumentId: ownDocument?.id ?? null,
    });
    status = "added";
  }
  revalidatePath("/notebook");
  revalidatePath("/vocabulary");
  return { status };
}
