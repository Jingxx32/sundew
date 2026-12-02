"use server";

import { requireUser } from "@/lib/auth/session";
import { findEntries, type DictionaryLookup } from "@/lib/dictionary/lookup";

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
