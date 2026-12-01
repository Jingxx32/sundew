/** Shared dictionary types. Plain module: imported by the schema, so no runtime deps. */

export const DICT_POS = [
  "noun",
  "verb",
  "adj",
  "adv",
  "pron",
  "prep",
  "conj",
  "det",
  "article",
  "intj",
  "num",
  "phrase",
  "prep_phrase",
  "contraction",
  "particle",
] as const;
export type DictPos = (typeof DICT_POS)[number];

export type DictExample = { fr: string; en: string | null };
export type DictSense = { gloss: string; tags: string[]; examples: DictExample[]; synonyms: string[] };
/** A Wikimedia Commons recording; `file` is its Commons file name (for the speaker credit). */
export type DictAudio = { url: string; file: string; region: string | null };
export type DictAiExtras = {
  /** Indexes into the entry's `senses`, most useful first. */
  senseOrder: number[];
  examples: DictExample[];
  collocations: DictExample[];
  synonyms: string[];
};
export type DictEntrySource = "wiktionary" | "ai";
