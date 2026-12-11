/**
 * Fill-in word review: one batched call that takes each word's original sentence, marks the
 * word in it, translates it to English and says whether the word is really this entry.
 * Design: docs/superpowers/specs/2026-12-10-word-review-cloze-design.md
 */

import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { validateClozeItem, type ClozeCache, type ClozeSourceInput } from "@/lib/vocabulary/word-cloze";
import { getChatAI, MODELS, REASONING } from "./client";

export const CLOZE_BATCH_MAX = 20;

const ClozeBatchSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      sentence: z.string(),
      answer: z.string(),
      en: z.string(),
      sameWord: z.boolean(),
      gloss: z.string(),
    }),
  ),
});

const SYSTEM_PROMPT = `You prepare fill-in-the-blank review cards for a French learner (A2–B1). Each item gives a dictionary word (lemma and its English gloss), the form the learner clicked, and the French text where the learner met it.

For every item, return the same id and:
- "sentence": the one sentence of the text that contains the clicked word, copied exactly, character for character. Leave out answer options, numbering such as "A." or "Question 3.", and other sentences.
- "answer": the word exactly as it is written in that sentence (the inflected form, e.g. "cherche", "longue", "dents"). For a reflexive verb give the verb form without its pronoun ("blessé" in "s'est blessé"). Without an elided article or pronoun ("ensemble" in "L'ensemble").
- "en": a natural English translation of the whole sentence.
- "sameWord": true if the word in the sentence is this lemma with this meaning; false if it is a different word that only looks the same (e.g. lemma "garer" "to park" but the sentence has "la gare" "the station").
- "gloss": the English meaning of the word as used in this sentence, a few words.`;

/** One call for up to CLOZE_BATCH_MAX words. Only validated results are returned, keyed by id. */
export async function translateClozeSentences(
  items: ClozeSourceInput[],
  signal?: AbortSignal,
): Promise<Map<string, ClozeCache>> {
  if (items.length > CLOZE_BATCH_MAX) throw new Error("Too many sentences in one call");
  const out = new Map<string, ClozeCache>();
  if (items.length === 0) return out;
  const list = items
    .map((i) => `id: ${i.id}\nlemma: ${i.lemma} (${i.gloss})\nclicked: ${i.surface}\ntext: ${i.text}`)
    .join("\n\n");
  const completion = await (await getChatAI("lookup")).chat.completions.parse(
    {
      model: MODELS.lookup,
      ...REASONING,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: list },
      ],
      response_format: zodResponseFormat(ClozeBatchSchema, "word_cloze"),
      temperature: 0.2,
    },
    { signal },
  );
  const parsed = completion.choices[0].message.parsed;
  if (!parsed) throw new Error("No result from word cloze translation");
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const raw of parsed.items) {
    const input = byId.get(raw.id);
    const valid = input ? validateClozeItem(input, raw) : null;
    if (input && valid) out.set(input.id, valid);
  }
  return out;
}
