/** The key a typed or selected word is looked up by. Pure. */
import { normWord } from "./wiktionary";

const ELISION = /^(?:jusqu|lorsqu|puisqu|quoiqu|qu|l|d|j|n|s|c|m|t)'/;
const EDGE_NON_LETTERS = /^[^\p{L}]+|[^\p{L}]+$/gu;

/** Normalised, surrounding punctuation trimmed, elision stripped ("«L’homme.»" → "homme"). */
export function lookupKey(query: string): string {
  const word = normWord(query).replace(EDGE_NON_LETTERS, "");
  const stripped = word.replace(ELISION, "");
  return stripped.length > 0 ? stripped : word;
}
