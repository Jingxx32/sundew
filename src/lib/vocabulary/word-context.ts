/**
 * Guesses how a French word is used from the words right before and after it, to tell apart
 * forms shared by a noun or adjective and a verb ("le monde" / "monder"). Pure: no I/O.
 */
import { normWord } from "@/lib/dictionary/wiktionary";

const ELIDED = /^(?:jusqu|lorsqu|puisqu|quoiqu|qu|l|d|j|n|s|c|m|t)'/;
/** Stands for punctuation or a line break: what comes before it says nothing about the next word. */
const BREAK = ".";
/** Stands for any number, which works like a determiner ("45 minutes"). */
const NUMBER = "0";

const words = (list: string) => new Set(list.split(" "));

const DETERMINERS = words(
  "un une des du au aux ce cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs " +
    "quel quelle quels quelles chaque quelque quelques plusieurs aucun aucune deux trois quatre cinq six sept huit neuf dix " +
    "le la les l' d' de en sans avec par sur sous dans entre à contre comme " + NUMBER,
);
/** Also determiners or prepositions, but object pronouns between a subject and its verb ("il la porte"). */
const OBJECT_PRONOUNS = words("le la les l' leur en");
const BEFORE_VERB = words("je j' tu il elle on nous vous ils elles qui ne n' se s' me m' te t' lui y ça cela");
const BE = words("être été étant suis es est sommes êtes sont étais était étions étaient sera seront serait seraient soit");
const HAVE = words("avoir ayant ai as a avons avez ont avais avait avions aviez avaient aura aurai auront aurait auraient");
const DEGREE = words("très plus moins trop assez aussi si semble devient");

/**
 * - `noun`, `adj`, `verb`: the words around it fit only this.
 * - `participle`: a participle after "être"; the verb's passive or past, or an adjective ("je suis désolé").
 * - `after-noun`: an adjective ("un contrat jeune") or a verb with a noun subject ("Marie aide").
 */
export type Reading = "noun" | "adj" | "verb" | "participle" | "after-noun";

export type FormKinds = {
  isNoun: (word: string) => boolean;
  isAdjective: (word: string) => boolean;
  isParticiple: (word: string) => boolean;
};

/** Words of a text in order, normalised like dictionary keys, elided ones on their own ("l'été" → "l'", "été"). */
export function wordsInOrder(text: string): string[] {
  const out: string[] = [];
  for (const [part] of normWord(text).matchAll(/[a-zàâäçéèêëîïôöùûüÿœæ'-]+|[^a-zàâäçéèêëîïôöùûüÿœæ'-]+/g)) {
    if (/[.!?;:,()«»"\n]/.test(part)) out.push(BREAK);
    if (/\d/.test(part)) out.push(NUMBER);
    if (!/^[a-zàâäçéèêëîïôöùûüÿœæ'-]/.test(part)) continue;
    const elided = part.match(ELIDED)?.[0] ?? "";
    if (elided) out.push(elided);
    const word = part.slice(elided.length).replace(/^['-]+|['-]+$/g, "");
    if (word) out.push(word);
  }
  return out;
}

/** How `words[i]` is used, or null when the words around it do not tell. */
export function readWord(words: string[], i: number, forms: FormKinds): Reading | null {
  const [before2, before, word, after] = [words[i - 2], words[i - 1], words[i], words[i + 1]];
  if (before === undefined || before === BREAK) return null;
  if (BEFORE_VERB.has(before)) return "verb";
  if (OBJECT_PRONOUNS.has(before) && BEFORE_VERB.has(before2)) return "verb";
  if (BE.has(before)) return forms.isParticiple(word) ? "participle" : "adj";
  if (HAVE.has(before)) return forms.isParticiple(word) ? "verb" : "noun";
  if (DETERMINERS.has(before)) return after !== undefined && forms.isNoun(after) ? "adj" : "noun";
  if (DEGREE.has(before)) return forms.isParticiple(word) ? null : "adj";
  if (forms.isAdjective(before) && DETERMINERS.has(before2)) return "noun";
  return forms.isNoun(before) ? "after-noun" : null;
}
