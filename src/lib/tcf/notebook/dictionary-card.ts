import type { NoteTopic } from "./topics";

/**
 * A vocabulary card built from a stored look-up, with no AI call (notebook-cards spec §5.3).
 * Used by the dictionary's Add to notebook, the saved-word migration and the sample workspace.
 */
export function dictionaryCard(input: { lemma: string; gloss: string; inContext: string | null; sentence: string | null }): {
  point: string;
  front: string;
  back: string;
  topic: NoteTopic;
} {
  const lemma = input.lemma.trim();
  const sentence = input.sentence?.trim();
  const inContext = input.inContext?.trim();
  const gloss = input.gloss.trim() || lemma;
  return {
    point: `${lemma} — ${gloss}`.slice(0, 160),
    front: [`What does « ${lemma} » mean?`, sentence].filter(Boolean).join("\n").slice(0, 400),
    back: [gloss, inContext && `Here: ${inContext}`].filter(Boolean).join("\n").slice(0, 400),
    topic: lemma.includes(" ") ? "fixed_expression" : "word_meaning",
  };
}
