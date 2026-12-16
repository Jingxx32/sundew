import "server-only";

import { after } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { dictionaryEntries, documents, tcfNotes, tcfQuestions, tcfSets, userVocabulary, vocabularyGaps } from "@/lib/db/schema";
import { fillEntryExtras } from "@/lib/dictionary/extras";
import { explanationLocatorLabel } from "@/lib/tcf/parse-explanation";
import { enrichEntryForUser } from "@/lib/vocabulary/enrich-entry";
import type { LookupSource } from "@/lib/vocabulary/types";
import { findVocabularyNoteByLemma } from "./queries";
import { reviveNoteForUser } from "./revive";
import { wordRecordTitle, wordRecordTopic } from "./word-record";

export type AddWordStatus = "added" | "revived" | "already";

const SENTENCE_MAX = 500;

/** Where a TCF word came from, as the notebook shows it: question id and its locator (CO-T1-Q5). */
async function tcfSourceOf(questionId: string): Promise<{ sourceQuestionId: string; sourceLocator: string } | null> {
  const [q] = await db
    .select({ orderIndex: tcfQuestions.orderIndex, testNumber: tcfSets.testNumber, free: tcfSets.free, skill: tcfSets.skill })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfSets.id, tcfQuestions.setId))
    .where(eq(tcfQuestions.id, questionId))
    .limit(1);
  if (!q) return null;
  return {
    sourceQuestionId: questionId,
    sourceLocator: explanationLocatorLabel({ skill: q.skill, test: q.testNumber, free: q.free, question: q.orderIndex }),
  };
}

/**
 * The dictionary's Add to notebook (notebook-records spec §6.3): marks the word saved, starts its
 * full entry, and keeps a word record that links the dictionary entry, with no AI call. A word
 * that already has a record is left alone (its entry link filled in if missing), or revived if it
 * was dismissed. Starts the entry's examples and phrases when it has none. The caller has checked
 * the member gate and written the learner's vocabulary row.
 */
export async function addWordRecordForUser(
  userId: string,
  input: { lemma: string; entryId: string | null; sentence: string | null; source: LookupSource | null },
): Promise<AddWordStatus> {
  const [word] = await db
    .update(userVocabulary)
    .set({ savedAt: new Date() })
    .where(and(eq(userVocabulary.userId, userId), eq(userVocabulary.lemma, input.lemma)))
    .returning({ lemma: userVocabulary.lemma, translation: userVocabulary.translation, enrichedAt: userVocabulary.enrichedAt });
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
  const sharedEntryId = input.entryId;
  if (sharedEntryId) {
    const [entry] = await db
      .select({ aiExtras: dictionaryEntries.aiExtras })
      .from(dictionaryEntries)
      .where(eq(dictionaryEntries.id, sharedEntryId))
      .limit(1);
    if (entry && !entry.aiExtras) {
      // The record shows the entry's examples and phrases; fill them once, shared by every learner.
      after(async () => {
        try {
          await fillEntryExtras(sharedEntryId);
        } catch (err) {
          console.error(`extras fill failed for entry ${sharedEntryId}:`, err);
        }
      });
    }
  }

  const existing = await findVocabularyNoteByLemma(userId, word.lemma);
  if (existing) {
    if (sharedEntryId) {
      await db
        .update(tcfNotes)
        .set({ dictionaryEntryId: sharedEntryId })
        .where(and(eq(tcfNotes.id, existing.id), eq(tcfNotes.userId, userId), isNull(tcfNotes.dictionaryEntryId)));
    }
    if (existing.status !== "dismissed") return "already";
    await reviveNoteForUser(userId, existing.id);
    return "revived";
  }

  const source = input.source;
  const [ownDocument] =
    source?.type === "reading"
      ? await db
          .select({ id: documents.id })
          .from(documents)
          .where(and(eq(documents.id, source.documentId), eq(documents.userId, userId)))
          .limit(1)
      : [];
  const tcf = source?.type === "tcf" ? await tcfSourceOf(source.tcfQuestionId) : null;
  const [gap] = await db
    .select({ id: vocabularyGaps.id })
    .from(vocabularyGaps)
    .where(and(eq(vocabularyGaps.userId, userId), eq(vocabularyGaps.lemma, word.lemma), eq(vocabularyGaps.gapType, "recognition")))
    .limit(1);
  await db.insert(tcfNotes).values({
    userId,
    kind: "vocabulary",
    lemma: word.lemma,
    vocabularyGapId: gap?.id ?? null,
    dictionaryEntryId: sharedEntryId,
    topic: wordRecordTopic(word.lemma),
    point: wordRecordTitle(word.lemma, word.translation ?? ""),
    body: null,
    sentence: input.sentence?.trim().slice(0, SENTENCE_MAX) || null,
    sourceDocumentId: ownDocument?.id ?? null,
    sourceQuestionId: tcf?.sourceQuestionId ?? null,
    sourceLocator: tcf?.sourceLocator ?? null,
  });
  return "added";
}
