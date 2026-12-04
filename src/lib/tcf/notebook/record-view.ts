import type { DictionaryEntryView } from "@/lib/dictionary/lookup";

/** What a word record shows from its dictionary entry (notebook-records spec §5.3). */
export type WordRecordView = {
  lemma: string;
  ipa: string | null;
  pos: string;
  senses: string[];
  examples: string[];
  phrases: string[];
  sentence: string | null;
};

const SENSES = 3;
const EXAMPLES = 3;
const PHRASES = 4;

/**
 * A word record's view of its entry: the top senses (the entry view is already in the AI's
 * order), AI examples or else the dictionary's own, and AI phrases. Null without an entry.
 */
export function wordRecordView(entry: DictionaryEntryView | null, sentence: string | null): WordRecordView | null {
  if (!entry) return null;
  const aiExamples = entry.aiExtras?.examples.map((x) => x.fr) ?? [];
  const examples = aiExamples.length ? aiExamples : entry.senses.flatMap((s) => s.examples.map((x) => x.fr));
  return {
    lemma: entry.lemma,
    ipa: entry.ipa,
    pos: entry.pos,
    senses: entry.senses.slice(0, SENSES).map((s) => s.gloss),
    examples: examples.slice(0, EXAMPLES),
    phrases: (entry.aiExtras?.collocations ?? []).map((x) => x.fr).slice(0, PHRASES),
    sentence,
  };
}
