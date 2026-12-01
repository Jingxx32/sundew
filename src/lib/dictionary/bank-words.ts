/** Words in TCF bank text, normalised like dictionary keys. Pure: no I/O. */
import { normWord } from "./wiktionary";

export type BankQuestion = { level: "A1" | "A2" | "B1" | "B2" | "C1" | "C2"; texts: string[] };

const ELISION = /^(?:jusqu|lorsqu|puisqu|quoiqu|qu|l|d|j|n|s|c|m|t)'/;
const SINGLE_LETTER_WORDS = new Set(["a", "à", "y", "ô"]);

export function extractWords(text: string): string[] {
  const out = new Set<string>();
  for (const raw of normWord(text).split(/[^a-zàâäçéèêëîïôöùûüÿœæ'-]+/)) {
    const word = raw.replace(ELISION, "").replace(/^['-]+|['-]+$/g, "");
    if (word.length < 2 && !SINGLE_LETTER_WORDS.has(word)) continue;
    out.add(word);
  }
  return [...out];
}
