/** Turns a dictionary entry into the look-up shape the vocabulary tables store. Pure. */
import type { LookupResult } from "@/lib/ai/lookup";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import type { DictAiExtras, DictSense } from "./types";

const POS_LABELS: Record<string, string> = {
  adj: "adjective",
  adv: "adverb",
  pron: "pronoun",
  prep: "preposition",
  conj: "conjunction",
  det: "determiner",
  intj: "interjection",
  num: "numeral",
  prep_phrase: "phrase",
};
const MAX_EXAMPLES = 2;

export function entryToLookupResult(e: {
  lemma: string;
  pos: string;
  gender: string | null;
  senses: DictSense[];
  tcfFirstLevel: string | null;
  aiExtras: DictAiExtras | null;
}): LookupResult {
  // Senses arrive in display order (look-up views apply the AI order already).
  const senses = e.senses;
  const gloss = senses[0]?.gloss ?? "";
  const base = POS_LABELS[e.pos] ?? e.pos;
  const gender = e.gender?.startsWith("f") ? " · fem." : e.gender?.startsWith("m") ? " · masc." : "";
  const examples = e.aiExtras?.examples.length
    ? e.aiExtras.examples.map((x) => x.fr)
    : senses.flatMap((s) => s.examples.map((x) => x.fr));
  const level = (CEFR_LEVELS as readonly string[]).includes(e.tcfFirstLevel ?? "") ? (e.tcfFirstLevel as CefrLevel) : "B1";
  return {
    lemma: e.lemma,
    pos: e.pos === "noun" ? `noun${gender}` : base,
    level,
    translation: gloss,
    lemma_translation: gloss,
    in_context: "",
    examples: examples.slice(0, MAX_EXAMPLES),
  };
}
