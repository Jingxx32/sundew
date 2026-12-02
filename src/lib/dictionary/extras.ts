import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { dictionaryEntries, dictionaryForms } from "@/lib/db/schema";
import { getChatAI, MODELS, REASONING } from "@/lib/ai/client";
import { lookupWord } from "@/lib/ai/lookup";
import { buildFillMessages, FILL_MAX_TOKENS, FILL_RESPONSE_FORMAT, parseFill } from "./ai-fill";
import { findEntries, type DictionaryLookup } from "./lookup";
import { lookupKey } from "./lookup-key";
import type { DictAiExtras, DictPos } from "./types";

/**
 * Generates an entry's learner extras once and stores them for everyone. A concurrent
 * request that wrote first wins: its extras are returned and this answer is dropped.
 */
export async function fillEntryExtras(entryId: string): Promise<DictAiExtras | null> {
  const [entry] = await db.select().from(dictionaryEntries).where(eq(dictionaryEntries.id, entryId)).limit(1);
  if (!entry) return null;
  if (entry.aiExtras) return entry.aiExtras;

  const completion = await (await getChatAI("lookup")).chat.completions.create({
    model: MODELS.enrich,
    ...REASONING,
    messages: buildFillMessages(entry),
    response_format: FILL_RESPONSE_FORMAT,
    max_tokens: FILL_MAX_TOKENS,
    temperature: 0.4,
  });
  const extras = parseFill(completion.choices[0]?.message.content ?? "", entry.senses.length);
  if (!extras) return null;

  await db
    .update(dictionaryEntries)
    .set({ aiExtras: extras, aiModel: MODELS.enrich, aiFilledAt: new Date(), updatedAt: new Date() })
    .where(and(eq(dictionaryEntries.id, entryId), isNull(dictionaryEntries.aiFilledAt)));
  const [stored] = await db.select({ aiExtras: dictionaryEntries.aiExtras }).from(dictionaryEntries).where(eq(dictionaryEntries.id, entryId)).limit(1);
  return stored?.aiExtras ?? extras;
}

/** Why the word takes this form in this sentence (the look-up model's `in_context`). */
export async function sentenceExplanation(surface: string, sentence: string): Promise<string> {
  return (await lookupWord(surface, sentence.slice(0, 600))).in_context;
}

const POS_FROM_LABEL: Record<string, DictPos> = {
  verb: "verb",
  noun: "noun",
  adjective: "adj",
  adverb: "adv",
  preposition: "prep",
  pronoun: "pron",
  conjunction: "conj",
  interjection: "intj",
  determiner: "det",
  article: "article",
  phrase: "phrase",
};

/** An AI-only entry for a word Wiktionary does not have: gloss, POS, examples — never IPA or forms. */
export async function createAiOnlyEntry(word: string, userId: string): Promise<DictionaryLookup> {
  const key = lookupKey(word);
  // Never spend AI on (or attach forms to) a word the dictionary already has.
  const existing = await findEntries(key);
  if (existing.via !== "none") return existing;
  const r = await lookupWord(key, "");
  // An English or made-up word comes back glossed as itself: keep it out of the shared dictionary.
  const gloss = (r.lemma_translation || r.translation).trim().toLowerCase();
  if (!gloss || (gloss === key && !/[àâäçéèêëîïôöùûüÿœæ]/i.test(key))) return existing;
  const lemma = lookupKey(r.lemma || key);
  const posLabel = r.pos.split(/[\s·]+/)[0]?.toLowerCase() ?? "";
  const pos = POS_FROM_LABEL[posLabel] ?? "phrase";
  const gender = /\bfem/.test(r.pos) ? "f" : /\bmasc/.test(r.pos) ? "m" : null;
  const extras: DictAiExtras = { senseOrder: [0], examples: r.examples.map((fr) => ({ fr, en: null })), collocations: [], synonyms: [] };

  await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(dictionaryEntries)
      .values({
        lemma,
        pos,
        gender,
        senses: [{ gloss: r.lemma_translation || r.translation, tags: [], examples: [], synonyms: [] }],
        source: "ai",
        aiExtras: extras,
        aiModel: MODELS.lookup,
        aiFilledAt: new Date(),
        createdBy: userId,
      })
      .onConflictDoNothing()
      .returning({ id: dictionaryEntries.id });
    // Forms are attached only to an entry this call created, never to an existing one.
    if (!inserted) return;
    const forms = [{ form: lemma, entryId: inserted.id, description: "dictionary form" }];
    if (key !== lemma) forms.push({ form: key, entryId: inserted.id, description: "form" });
    await tx.insert(dictionaryForms).values(forms).onConflictDoNothing();
  });
  return findEntries(key);
}
