/**
 * Fill-in word review: find a word in a sentence, blank it, choose which sentence a review
 * uses and grade the typed answer. Pure (no db or server-only imports), so node:test can load it.
 * Design: docs/superpowers/specs/2026-12-10-word-review-cloze-design.md
 */

import { normalizeFillAnswer } from "@/lib/quiz/grading";

export type ClozeVariant = { kind: "met" } | { kind: "example"; index: number } | { kind: "gloss" };

export const BLANK = "____";

const LETTER = /[\p{L}\p{M}]/u;
const ELIDED_PREFIX = /^(?:qu|[ldjmnst])['’]\s*/iu;

/**
 * The first whole-word occurrence of one of `forms` in `sentence`, longest form first,
 * case-insensitive. An apostrophe before it is a boundary, so "L'ensemble" matches "ensemble".
 * Offsets and `form` refer to the NFC sentence; pass the same NFC text to `blankAt`.
 */
export function findForm(sentence: string, forms: string[]): { start: number; end: number; form: string } | null {
  const text = sentence.normalize("NFC");
  const lower = text.toLocaleLowerCase("fr");
  const candidates = [...new Set(forms.map((f) => f.normalize("NFC").trim().toLocaleLowerCase("fr")).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  for (const form of candidates) {
    for (let start = lower.indexOf(form); start >= 0; start = lower.indexOf(form, start + 1)) {
      const end = start + form.length;
      if (LETTER.test(text[start - 1] ?? "") || LETTER.test(text[end] ?? "")) continue;
      return { start, end, form: text.slice(start, end) };
    }
  }
  return null;
}

export function blankAt(sentence: string, m: { start: number; end: number }): string {
  return `${sentence.slice(0, m.start)}${BLANK}${sentence.slice(m.end)}`;
}

/**
 * Which sentence a review uses: the original on the first review, then dictionary examples in
 * turn; the original again when there are no examples. A word saved under the wrong headword
 * (`sameWord` false) only ever uses its original sentence.
 */
export function chooseVariant(o: { attempts: number; hasMet: boolean; examples: number; sameWord: boolean | null }): ClozeVariant {
  if (o.hasMet && (o.sameWord === false || o.attempts === 0 || o.examples === 0)) return { kind: "met" };
  if (o.examples > 0) return { kind: "example", index: Math.max(0, o.attempts - (o.hasMet ? 1 : 0)) % o.examples };
  return { kind: "gloss" };
}

/** Case and edge punctuation ignored, accents kept. */
function strict(value: string): string {
  return value.normalize("NFC").trim().toLocaleLowerCase("fr").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * Grades a typed answer against the form the sentence needs. A difference only in accents is
 * correct (`accentOnly`); another accepted form such as the lemma is correct (`otherForm`).
 * A leading elided article or pronoun the learner typed ("l'ensemble") is ignored.
 */
export function gradeFill(
  given: string,
  expected: string,
  alsoAccept: string[],
): { correct: boolean; accentOnly: boolean; otherForm: boolean } {
  const answer = given.normalize("NFC").trim().replace(ELIDED_PREFIX, "");
  if (!normalizeFillAnswer(answer)) return { correct: false, accentOnly: false, otherForm: false };
  if (strict(answer) === strict(expected)) return { correct: true, accentOnly: false, otherForm: false };
  if (normalizeFillAnswer(answer) === normalizeFillAnswer(expected)) return { correct: true, accentOnly: true, otherForm: false };
  if (alsoAccept.some((a) => normalizeFillAnswer(a) === normalizeFillAnswer(answer))) {
    return { correct: true, accentOnly: false, otherForm: true };
  }
  return { correct: false, accentOnly: false, otherForm: false };
}

/** First letter, then one "_" per further letter; spaces and apostrophes kept: "d _ _ _ _ _ _". */
export function hintFor(expected: string): string {
  let seenLetter = false;
  return [...expected.normalize("NFC").trim()]
    .map((ch) => {
      if (!LETTER.test(ch)) return ch;
      if (seenLetter) return "_";
      seenLetter = true;
      return ch;
    })
    .join(" ");
}

/** Reorders so that no two neighbours share a non-null key when another card can go between. */
export function spreadSharedSentences<T>(cards: T[], key: (c: T) => string | null): T[] {
  const rest = [...cards];
  const out: T[] = [];
  while (rest.length) {
    const last = out.length ? key(out[out.length - 1]) : null;
    const i = last === null ? 0 : rest.findIndex((c) => key(c) !== last);
    out.push(...rest.splice(i < 0 ? 0 : i, 1));
  }
  return out;
}

export type ClozeSourceInput = { id: string; lemma: string; gloss: string; surface: string; text: string };
export type ClozeCache = { sentence: string; answer: string; en: string; sameWord: boolean; gloss: string };

const SENTENCE_MAX = 300;
const loose = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr");

/**
 * Checks one AI result for a word's original sentence: the sentence is copied from the
 * input text, the answer is written in it (returned as written there), and the English and
 * gloss are present. Anything else is null, so the card uses its fallbacks.
 */
export function validateClozeItem(input: ClozeSourceInput, raw: unknown): ClozeCache | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.normalize("NFC").trim() : "");
  const sentence = str(r.sentence);
  const en = str(r.en);
  const gloss = str(r.gloss);
  if (!sentence || sentence.length > SENTENCE_MAX || !en || !gloss || typeof r.sameWord !== "boolean") return null;
  if (!loose(input.text).includes(loose(sentence))) return null;
  const match = findForm(sentence, [str(r.answer)]);
  if (!match) return null;
  return { sentence, answer: match.form, en, sameWord: r.sameWord, gloss };
}
