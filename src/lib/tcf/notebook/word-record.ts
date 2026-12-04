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
