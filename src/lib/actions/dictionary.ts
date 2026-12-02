"use server";

import { requireUser } from "@/lib/auth/session";
import { requireFeature } from "@/lib/access/guard";
import { assertAiBudget } from "@/lib/access/ai-guard";
import { createAiOnlyEntry, fillEntryExtras, sentenceExplanation } from "@/lib/dictionary/extras";
import { findEntries, type DictionaryLookup } from "@/lib/dictionary/lookup";
import type { DictAiExtras } from "@/lib/dictionary/types";

export type { DictionaryEntryView, DictionaryLookup } from "@/lib/dictionary/lookup";

const MAX_QUERY = 60;

/** Look a word up in the shared dictionary. Database only — no AI, open to guests. */
export async function lookupDictionary(query: string): Promise<DictionaryLookup> {
  await requireUser();
  const q = query.trim();
  // The input caps its length; anything else gets an empty result rather than an error.
  if (q.length === 0 || q.length > MAX_QUERY) return { query: q, surface: null, entries: [], via: "none" };
  return findEntries(q);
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

/** Members: an AI-written entry for a word the dictionary does not have. */
export async function createAiEntry(word: string): Promise<DictionaryLookup> {
  await requireFeature("lookup");
  await assertAiBudget("lookup");
  const w = word.trim();
  if (!/^\p{L}[\p{L}'’ -]{0,39}$/u.test(w)) return { query: w, surface: null, entries: [], via: "none" };
  return createAiOnlyEntry(w);
}
