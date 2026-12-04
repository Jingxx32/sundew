import type { NoteTopic } from "./topics";

const POINT_MAX = 160;

/** The title of a word record: "<lemma> — <first gloss>", or the lemma alone without a gloss. */
export function wordRecordTitle(lemma: string, gloss: string): string {
  const l = lemma.trim();
  const g = gloss.trim();
  return (g ? `${l} — ${g}` : l).slice(0, POINT_MAX);
}

/** Word records are filed under word meaning, or fixed expression when the lemma has a space. */
export function wordRecordTopic(lemma: string): NoteTopic {
  return lemma.trim().includes(" ") ? "fixed_expression" : "word_meaning";
}

/**
 * The sentence of a selection's text block that holds the word, for a record's "Met in": a
 * TCF or reader block is a whole passage. Case-insensitive; the whole text when not found.
 */
export function sentenceAround(text: string, surface: string): string {
  const whole = text.normalize("NFC").trim();
  const needle = surface.normalize("NFC").trim().toLocaleLowerCase("fr");
  const sentences = whole.split(/\n+|(?<=[.!?…»])\s+/).map((s) => s.trim()).filter(Boolean);
  return (needle && sentences.find((s) => s.toLocaleLowerCase("fr").includes(needle))) || whole;
}
