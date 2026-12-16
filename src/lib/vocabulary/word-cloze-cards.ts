import "server-only";

/**
 * Fill-in word review on the server: loads what a word's cards are built from, fills the
 * original-sentence cache with one AI call, and builds a card for a chosen sentence. Showing a
 * card and grading it both go through `resolveVariant`, so they cannot disagree.
 * Design: docs/superpowers/specs/2026-12-10-word-review-cloze-design.md
 */

import { and, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dictionaryEntries,
  dictionaryForms,
  documents,
  tcfNotes,
  userVocabulary,
  vocabularyReviewAttempts,
} from "@/lib/db/schema";
import { entryIdsForLemmas, lemmaKey } from "@/lib/dictionary/entry-ids";
import { CLOZE_BATCH_MAX, translateClozeSentences } from "@/lib/ai/word-cloze";
import { assertAiBudget } from "@/lib/access/ai-guard";
import { canUse, type Access } from "@/lib/access/features";
import { sentenceAround } from "@/lib/tcf/notebook/word-record";
import type { DictAiExtras, DictSense } from "@/lib/dictionary/types";
import { blankAt, findForm, needsTranslation, type ClozeCache, type ClozeSourceInput, type ClozeVariant } from "./word-cloze";

const SOURCE_TEXT_MAX = 400;
const AI_TIMEOUT_MS = 10_000;

export type ClozeSource = {
  lemma: string;
  surface: string;
  gloss: string;
  /** The original text trimmed to the sentence, or null when the word was never met in one. */
  metText: string | null;
  cache: { sentence: string; answer: string; en: string; sameWord: boolean; gloss: string } | null;
  /** When a translation was last attempted (set on failure too), so a failing one waits a day. */
  triedAt: Date | null;
  examples: { fr: string; en: string }[];
  forms: string[];
  metIn: string | null;
};

export type ResolvedCard = {
  /** The sentence with the blank, or null for the gloss-only card. */
  blanked: string | null;
  /** The whole sentence, read aloud on listening cards. */
  full: string | null;
  /** English context: the sentence's translation, or the word's gloss when there is none. */
  en: string;
  expected: string;
  alsoAccept: string[];
  /** The original sentence, shown after answering a card built on a dictionary example. */
  original: string | null;
  wrongWord: boolean;
  revealGloss: string;
};

/** Everything the cards for these lemmas are built from, keyed by lemma. */
export async function loadClozeSources(userId: string, lemmas: string[]): Promise<Map<string, ClozeSource>> {
  const out = new Map<string, ClozeSource>();
  if (lemmas.length === 0) return out;
  const [words, notes] = await Promise.all([
    db
      .select({
        lemma: userVocabulary.lemma,
        surface: userVocabulary.surface,
        translation: userVocabulary.translation,
        sentenceContext: userVocabulary.sentenceContext,
        inContext: userVocabulary.inContext,
        clozeFr: userVocabulary.clozeFr,
        clozeAnswer: userVocabulary.clozeAnswer,
        clozeEn: userVocabulary.clozeEn,
        clozeGloss: userVocabulary.clozeGloss,
        clozeSameWord: userVocabulary.clozeSameWord,
        clozeAt: userVocabulary.clozeAt,
      })
      .from(userVocabulary)
      .where(and(eq(userVocabulary.userId, userId), inArray(userVocabulary.lemma, lemmas))),
    db
      .select({
        lemma: tcfNotes.lemma,
        sentence: tcfNotes.sentence,
        sourceLocator: tcfNotes.sourceLocator,
        documentTitle: documents.title,
        dictionaryEntryId: tcfNotes.dictionaryEntryId,
      })
      .from(tcfNotes)
      .leftJoin(documents, eq(documents.id, tcfNotes.sourceDocumentId))
      .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.kind, "vocabulary"), inArray(tcfNotes.lemma, lemmas)))
      .orderBy(desc(tcfNotes.createdAt)),
  ]);

  const noteByLemma = new Map<string, (typeof notes)[number]>();
  for (const n of notes) if (n.lemma && !noteByLemma.has(lemmaKey(n.lemma))) noteByLemma.set(lemmaKey(n.lemma), n);

  const byLemma = await entryIdsForLemmas(lemmas);
  const entryIdOf = (lemma: string) => noteByLemma.get(lemmaKey(lemma))?.dictionaryEntryId ?? byLemma.get(lemmaKey(lemma)) ?? null;
  const entryIds = [...new Set(words.map((w) => entryIdOf(w.lemma)).filter((id): id is string => !!id))];
  const [entries, forms] = entryIds.length
    ? await Promise.all([
        db
          .select({ id: dictionaryEntries.id, senses: dictionaryEntries.senses, aiExtras: dictionaryEntries.aiExtras })
          .from(dictionaryEntries)
          .where(inArray(dictionaryEntries.id, entryIds)),
        db
          .select({ entryId: dictionaryForms.entryId, form: dictionaryForms.form })
          .from(dictionaryForms)
          .where(inArray(dictionaryForms.entryId, entryIds)),
      ])
    : [[], []];
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const formsById = new Map<string, string[]>();
  for (const f of forms) formsById.set(f.entryId, [...(formsById.get(f.entryId) ?? []), f.form]);

  for (const w of words) {
    if (!w.translation) continue; // a card needs a gloss, as the due counts assume
    const note = noteByLemma.get(lemmaKey(w.lemma));
    const entryId = entryIdOf(w.lemma);
    const entry = entryId ? entryById.get(entryId) : undefined;
    const wordForms = [w.lemma, ...(entryId ? (formsById.get(entryId) ?? []) : [])];
    const context = note?.sentence ?? w.sentenceContext ?? w.inContext;
    const metText = context ? sentenceAround(context, w.surface).slice(0, SOURCE_TEXT_MAX) : null;
    const cache =
      w.clozeFr && w.clozeAnswer && w.clozeEn && w.clozeGloss && w.clozeSameWord !== null
        ? { sentence: w.clozeFr, answer: w.clozeAnswer, en: w.clozeEn, sameWord: w.clozeSameWord, gloss: w.clozeGloss }
        : null;
    out.set(w.lemma, {
      lemma: w.lemma,
      surface: w.surface,
      gloss: w.translation,
      metText,
      cache,
      triedAt: w.clozeAt,
      examples: entry ? usableExamples(entry.senses, entry.aiExtras, wordForms) : [],
      forms: wordForms,
      metIn: note?.sourceLocator ?? note?.documentTitle ?? null,
    });
  }
  return out;
}

/** AI examples first, then Wiktionary ones; only those with English that contain a form of the word. */
function usableExamples(senses: DictSense[], extras: DictAiExtras | null, forms: string[]): { fr: string; en: string }[] {
  const all = [...(extras?.examples ?? []), ...senses.flatMap((s) => s.examples)];
  const seen = new Set<string>();
  const out: { fr: string; en: string }[] = [];
  for (const ex of all) {
    const fr = ex.fr?.normalize("NFC").trim();
    const en = ex.en?.trim();
    if (!fr || !en || seen.has(fr) || !findForm(fr, forms)) continue;
    seen.add(fr);
    out.push({ fr, en });
  }
  return out;
}

/**
 * Translates the original sentences of words that have none cached yet, in one call, for
 * members and admins. Failures and invalid results are logged and stamped with `cloze_at`
 * only: those cards use their fallbacks and are tried again after a day.
 */
export async function fillMissingCache(
  user: { id: string; access: string },
  sources: Map<string, ClozeSource>,
): Promise<void> {
  if (canUse(user.access as Access, "ai") !== true) return;
  const now = new Date();
  const missing = [...sources.values()]
    .filter((s) => s.metText && needsTranslation({ cached: s.cache !== null, triedAt: s.triedAt }, now))
    .slice(0, CLOZE_BATCH_MAX);
  if (missing.length === 0) return;
  const inputs: ClozeSourceInput[] = missing.map((s, i) => ({
    id: String(i),
    lemma: s.lemma,
    gloss: s.gloss,
    surface: s.surface,
    text: s.metText!,
  }));
  try {
    await assertAiBudget("lookup");
  } catch (err) {
    console.warn("[word-cloze] skipped:", err instanceof Error ? err.message : err);
    return;
  }
  let results = new Map<string, ClozeCache>();
  try {
    results = await translateClozeSentences(inputs, AbortSignal.timeout(AI_TIMEOUT_MS));
    for (const [id, r] of results) {
      const source = missing[Number(id)];
      await db
        .update(userVocabulary)
        .set({ clozeFr: r.sentence, clozeAnswer: r.answer, clozeEn: r.en, clozeGloss: r.gloss, clozeSameWord: r.sameWord, clozeAt: now })
        .where(and(eq(userVocabulary.userId, user.id), eq(userVocabulary.lemma, source.lemma)));
      source.cache = r;
    }
    const failed = missing.length - results.size;
    if (failed > 0) console.warn(`[word-cloze] ${failed} of ${missing.length} sentences were not usable`);
  } catch (err) {
    console.error("[word-cloze] translation failed:", err);
  }
  const failedLemmas = missing.filter((_, i) => !results.has(String(i))).map((s) => s.lemma);
  if (failedLemmas.length > 0) {
    await db
      .update(userVocabulary)
      .set({ clozeAt: now })
      .where(and(eq(userVocabulary.userId, user.id), inArray(userVocabulary.lemma, failedLemmas)))
      .catch((err) => console.error("[word-cloze] could not record failed attempts:", err));
  }
}

/** The original sentence as a card can use it: the cached one, else found in code; null when unusable. */
function metCard(s: ClozeSource): { full: string; match: { start: number; end: number; form: string }; en: string | null } | null {
  if (s.cache) {
    const match = findForm(s.cache.sentence, [s.cache.answer]);
    if (match) return { full: s.cache.sentence.normalize("NFC"), match, en: s.cache.en };
  }
  if (!s.metText) return null;
  const full = s.metText.normalize("NFC");
  const match = findForm(full, [s.surface]) ?? findForm(full, s.forms);
  return match ? { full, match, en: null } : null;
}

export function hasMetSentence(s: ClozeSource): boolean {
  return metCard(s) !== null;
}

/** Builds the card for a chosen sentence, or null when that sentence is not available. */
export function resolveVariant(s: ClozeSource, variant: ClozeVariant): ResolvedCard | null {
  const wrongWord = s.cache?.sameWord === false;
  const revealGloss = wrongWord ? s.cache!.gloss : s.gloss;
  const alsoAccept = wrongWord ? [s.surface] : [s.lemma, s.surface];
  const met = metCard(s);
  if (variant.kind === "met") {
    if (!met) return null;
    return {
      blanked: blankAt(met.full, met.match),
      full: met.full,
      en: met.en ?? s.gloss,
      expected: met.match.form,
      alsoAccept,
      original: null,
      wrongWord,
      revealGloss,
    };
  }
  if (variant.kind === "example") {
    const ex = wrongWord ? undefined : s.examples[variant.index];
    const match = ex ? findForm(ex.fr, s.forms) : null;
    if (!ex || !match) return null;
    return {
      blanked: blankAt(ex.fr, match),
      full: ex.fr,
      en: ex.en,
      expected: match.form,
      alsoAccept,
      original: met?.full ?? null,
      wrongWord,
      revealGloss,
    };
  }
  return { blanked: null, full: null, en: s.gloss, expected: s.lemma, alsoAccept: [s.surface], original: null, wrongWord, revealGloss };
}

/** Earlier review attempts per gap: which sentence a review uses depends on it. */
export async function attemptCounts(userId: string, gapIds: string[]): Promise<Map<string, number>> {
  if (gapIds.length === 0) return new Map();
  const rows = await db
    .select({ gapId: vocabularyReviewAttempts.gapId, n: count() })
    .from(vocabularyReviewAttempts)
    .where(and(eq(vocabularyReviewAttempts.userId, userId), inArray(vocabularyReviewAttempts.gapId, gapIds)))
    .groupBy(vocabularyReviewAttempts.gapId);
  return new Map(rows.map((r) => [r.gapId, r.n]));
}
