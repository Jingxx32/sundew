/** The per-user fields a repeated look-up or mark refreshes on `user_vocabulary`. Pure. */
import type { LookupResult } from "@/lib/ai/lookup";

/**
 * richEntry, savedAt and enrichedAt are never touched. An explanation and the sentence it
 * explains travel together: a write without an explanation (a dictionary Mark) keeps the
 * stored pair instead of blanking it.
 */
export type EntryConflictUpdate = {
  pos: string;
  translation: string;
  cefrLevel: LookupResult["level"];
  examples: string[];
  lookedUpAt: Date;
  inContext?: string;
  sentenceContext?: string | null;
};

export function entryConflictUpdate(result: LookupResult, sentenceContext: string | null): EntryConflictUpdate {
  const set: EntryConflictUpdate = {
    pos: result.pos,
    translation: result.lemma_translation || result.translation,
    cefrLevel: result.level,
    examples: result.examples,
    lookedUpAt: new Date(),
  };
  return result.in_context ? { ...set, inContext: result.in_context, sentenceContext } : set;
}
