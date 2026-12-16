"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { addWordRecordForUser, type AddWordStatus } from "@/lib/tcf/notebook/add-word";
import { findSavedVocabularyLemmas } from "@/lib/tcf/notebook/queries";
import { sentenceAround } from "@/lib/tcf/notebook/word-record";
import { notebookUndoSchema, snapshotBeforeSave, undoSaveForUser, type NotebookUndo } from "@/lib/tcf/notebook/undo-save";
import { saveSurface } from "@/components/dictionary/selection";
import { conjugationTable, type ConjugationTable } from "@/lib/dictionary/conjugation";
import { entryToLookupResult } from "@/lib/dictionary/mark";
import { recordOccurrence, upsertAlias, upsertEntry } from "@/lib/vocabulary/helpers";
import { normWord } from "@/lib/dictionary/wiktionary";
import { upsertGap } from "@/lib/vocabulary/gaps";
import { assertLookupSource } from "@/lib/vocabulary/source-scope";
import type { LookupResult } from "@/lib/ai/lookup";
import type { LookupSource } from "@/lib/vocabulary/types";
import { userVocabulary, type VocabGapType } from "@/lib/db/schema";
import { requireFeature } from "@/lib/access/guard";
import { assertAiBudget } from "@/lib/access/ai-guard";
import { createAiOnlyEntry, fillEntryExtras, sentenceExplanation } from "@/lib/dictionary/extras";
import { entriesByIds, findEntries, type DictionaryLookup } from "@/lib/dictionary/lookup";
import type { DictAiExtras } from "@/lib/dictionary/types";

export type { DictionaryEntryView, DictionaryLookup } from "@/lib/dictionary/lookup";
export type { ConjugationTable } from "@/lib/dictionary/conjugation";
export type { NotebookUndo } from "@/lib/tcf/notebook/undo-save";

const MAX_QUERY = 60;

/** Look a word up in the shared dictionary. Database only — no AI, open to guests. */
export async function lookupDictionary(query: string): Promise<DictionaryLookup> {
  const user = await requireUser();
  const q = query.trim();
  // The input caps its length; anything else gets an empty result rather than an error.
  if (q.length === 0 || q.length > MAX_QUERY) return { query: q, surface: null, entries: [], via: "none" };
  const lookup = await findEntries(q);
  if (lookup.entries.length === 0) return lookup;
  const saved = await findSavedVocabularyLemmas(
    user.id,
    lookup.entries.map((e) => e.lemma),
  );
  return {
    ...lookup,
    entries: lookup.entries.map((e) => ({
      ...e,
      inNotebook: saved.has(e.lemma.normalize("NFC").trim().toLowerCase()),
    })),
  };
}

/** Members: generate an entry's examples, phrases and synonyms on its first look-up. */
export async function generateEntryExtras(entryId: string): Promise<DictAiExtras | null> {
  await requireFeature("lookup");
  await assertAiBudget("lookup");
  return fillEntryExtras(entryId);
}

/** Members: why the word takes this form in this sentence. Not cached. */
export async function explainInSentence(surface: string, sentence: string): Promise<string> {
  await requireFeature("lookup");
  await assertAiBudget("lookup");
  return sentenceExplanation(surface.trim().slice(0, MAX_QUERY), sentence);
}

/** An AI-written entry for a word the dictionary does not have (shared for members; personal-only for guests). */
export async function createAiEntry(word: string): Promise<DictionaryLookup> {
  const user = await requireFeature("lookup");
  await assertAiBudget("lookup");
  const w = word.trim();
  if (!/^\p{L}[\p{L}'’ -]{0,39}$/u.test(w)) return { query: w, surface: null, entries: [], via: "none" };
  return createAiOnlyEntry(w, user.id, { persistShared: user.access !== "guest" });
}

export type MarkKind = VocabGapType | "save";

/**
 * Mark (or save) a looked-up word: writes the learner's vocabulary row from the dictionary
 * entry, the occurrence and the chosen gap in one transaction. No AI, so guests can mark
 * inside their TCF scope. "save" is Add to notebook (members only): it also flags the word as
 * saved, starts its full entry and keeps or revives its word record. Only "save" may come from a
 * typed look-up (no source): it then records the entry's lemma and no occurrence.
 */
export async function markDictionaryWord(input: {
  entryId: string;
  surface: string;
  sentenceContext: string;
  source: LookupSource | null;
  kind: MarkKind;
}): Promise<{ lemma: string; notebook?: AddWordStatus; undo?: NotebookUndo }> {
  if (input.source === null && input.kind !== "save") throw new Error("A source is required for this mark");
  const source = input.source;
  const user = input.kind === "save" ? await requireFeature("notebook") : await requireUser();
  if (source) await assertLookupSource(user.id, source, tcfAccessFor(user.access, guestTcfSampleEnabled()));
  let entryLemma: string;
  let sharedEntryId: string | null = null;
  let result: LookupResult;
  if (input.entryId.startsWith("guest:")) {
    const guestLemma = input.entryId.slice("guest:".length);
    const [ownWord] = await db
      .select()
      .from(userVocabulary)
      .where(and(eq(userVocabulary.userId, user.id), eq(userVocabulary.lemma, guestLemma)))
      .limit(1);
    if (!ownWord) throw new Error("Dictionary entry not found");
    entryLemma = ownWord.lemma;
    result = {
      lemma: ownWord.lemma,
      pos: ownWord.pos ?? "",
      level: (ownWord.cefrLevel ?? "B1") as LookupResult["level"],
      translation: ownWord.translation ?? "",
      lemma_translation: ownWord.translation ?? "",
      in_context: ownWord.inContext ?? "",
      examples: (ownWord.examples as string[]) ?? [],
    };
  } else {
    const [entry] = await entriesByIds([input.entryId]);
    if (!entry) throw new Error("Dictionary entry not found");
    entryLemma = entry.lemma;
    sharedEntryId = entry.id;
    result = entryToLookupResult(entry);
  }
  const surface = normWord(saveSurface(input.surface, entryLemma, source)).slice(0, MAX_QUERY);
  const sentence = input.sentenceContext.slice(0, 2000);
  const undo = input.kind === "save" ? await snapshotBeforeSave(user.id, entryLemma) : undefined;
  await db.transaction(async (tx) => {
    await upsertEntry(user.id, entryLemma, surface, result, tx, sentence || null);
    await upsertAlias(user.id, surface, entryLemma, tx);
    if (source) {
      await recordOccurrence(
        {
          userId: user.id,
          lemma: entryLemma,
          surface,
          sentenceContext: sentence,
          sourceType: source.type,
          documentId: source.type === "reading" ? source.documentId : null,
          tcfQuestionId: source.type === "tcf" ? source.tcfQuestionId : null,
        },
        tx,
      );
    }
    await upsertGap({ userId: user.id, lemma: entryLemma, gapType: input.kind === "save" ? "recognition" : input.kind, source: "manual", dbx: tx });
  });
  if (input.kind === "save") {
    // The selection's context is its whole text block; the record keeps the sentence the word is in.
    const metIn = sentence ? sentenceAround(sentence, input.surface) : null;
    const notebook = await addWordRecordForUser(user.id, { lemma: entryLemma, entryId: sharedEntryId, sentence: metIn, source });
    return { lemma: entryLemma, notebook, undo };
  }
  // No revalidatePath: marks are made on reading and TCF pages, and a revalidating action
  // re-fetches the current page (a full reload when it predates the deployment). The
  // vocabulary and notebook pages are dynamic, so they are fresh on the next visit.
  return { lemma: entryLemma };
}

/** Undoes an Add to notebook from its snapshot, within a few minutes of the save. Members only, like saving. */
export async function undoNotebookSave(undo: NotebookUndo): Promise<void> {
  const user = await requireFeature("notebook");
  await undoSaveForUser(user.id, notebookUndoSchema.parse(undo));
}

/** The full conjugation table of a known verb (computed, no AI). */
export async function getConjugationTable(infinitive: string): Promise<ConjugationTable | null> {
  await requireUser();
  return conjugationTable(infinitive.trim().slice(0, MAX_QUERY));
}
