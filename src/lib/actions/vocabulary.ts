"use server";

import { eq, and, isNotNull, desc } from "drizzle-orm";
import { tcfTestLabel } from "@/lib/tcf/test-label";
import { db } from "@/lib/db";
import {
  userVocabulary,
  vocabularyOccurrences,
  documents,
  tcfQuestions,
  tcfSets,
} from "@/lib/db/schema";
import { lookupWord } from "@/lib/ai/lookup";
import type { FrenchVocabEntry } from "@/lib/ai/enrich";
import { enrichEntryForUser } from "@/lib/vocabulary/enrich-entry";
import { inNotebookLemmas } from "@/lib/tcf/notebook/queries";
import { resolveLookupForUser } from "@/lib/vocabulary/resolve-lookup";
import type { LookupOutcome, LookupSource, VocabEntrySummary, VocabEntryDetail } from "@/lib/vocabulary/types";
import { requireUser } from "@/lib/auth/session";
import { requireFeature } from "@/lib/access/guard";
import { assertAiBudget } from "@/lib/access/ai-guard";
import { sampleSetCondition } from "@/lib/access/tcf-guard";
import { guestTcfSampleEnabled, tcfAccessFor, type TcfAccess } from "@/lib/access/tcf-scope";

/* ------------------------------------------------------------------ */
/*  Types                                                               */
/* ------------------------------------------------------------------ */

export type { LookupOutcome, LookupSource, OccurrenceLink, VocabEntrySummary, VocabEntryDetail } from "@/lib/vocabulary/types";

/* ------------------------------------------------------------------ */
/*  Cache-first lookup                                                  */
/* ------------------------------------------------------------------ */

export async function resolveLookup(
  surface: string,
  sentenceContext: string,
  source: LookupSource,
): Promise<LookupOutcome> {
  const user = await requireUser();
  await assertLookupSource(user.id, source, tcfAccessFor(user.access, guestTcfSampleEnabled()));
  return resolveLookupForUser(user, surface, sentenceContext, source);
}

export async function reexplainInContext(lemma: string, sentenceContext: string): Promise<string> {
  const user = await requireFeature("lookup");
  await assertAiBudget("lookup");
  const owned = await db
    .select({ lemma: userVocabulary.lemma })
    .from(userVocabulary)
    .where(and(eq(userVocabulary.userId, user.id), eq(userVocabulary.lemma, lemma)))
    .limit(1);
  if (owned.length === 0) throw new Error("Vocabulary entry not found");
  const r = await lookupWord(lemma, sentenceContext);
  await db
    .update(userVocabulary)
    .set({ inContext: r.in_context, sentenceContext, lookedUpAt: new Date() })
    .where(and(eq(userVocabulary.userId, user.id), eq(userVocabulary.lemma, lemma)));
  return r.in_context;
}

/* ------------------------------------------------------------------ */
/*  Save + enrich                                                       */
/* ------------------------------------------------------------------ */

export async function enrichEntry(lemma: string): Promise<void> {
  const user = await requireFeature("enrich");
  await assertAiBudget("lookup");
  await enrichEntryForUser(user.id, lemma);
}

/* ------------------------------------------------------------------ */
/*  Library queries                                                     */
/* ------------------------------------------------------------------ */

export async function getVocabEntries(
  filter: { savedOnly?: boolean } = {},
): Promise<VocabEntrySummary[]> {
  const user = await requireUser();
  // Summary columns only — never pull the (potentially multi-KB) richEntry jsonb
  // for the list view.
  const rows = await db
    .select({
      lemma: userVocabulary.lemma,
      surface: userVocabulary.surface,
      pos: userVocabulary.pos,
      cefrLevel: userVocabulary.cefrLevel,
      translation: userVocabulary.translation,
      savedAt: userVocabulary.savedAt,
      enrichedAt: userVocabulary.enrichedAt,
    })
    .from(userVocabulary)
    .where(
      and(
        eq(userVocabulary.userId, user.id),
        filter.savedOnly ? isNotNull(userVocabulary.savedAt) : undefined,
      ),
    )
    .orderBy(desc(userVocabulary.lookedUpAt));
  const inNotebook = await inNotebookLemmas(user.id);
  return rows.map((r) => ({
    lemma: r.lemma,
    surface: r.surface,
    pos: r.pos,
    cefrLevel: r.cefrLevel,
    translation: r.translation,
    saved: r.savedAt != null,
    inNotebook: inNotebook.has(r.lemma),
    enriched: r.enrichedAt != null,
  }));
}

export async function getVocabEntryDetail(lemma: string): Promise<VocabEntryDetail | null> {
  const user = await requireUser();
  const row = (
    await db
      .select()
      .from(userVocabulary)
      .where(and(eq(userVocabulary.userId, user.id), eq(userVocabulary.lemma, lemma)))
      .limit(1)
  )[0];
  if (!row) return null;
  const occ = await db
    .select({
      sourceType: vocabularyOccurrences.sourceType,
      documentId: vocabularyOccurrences.documentId,
      documentTitle: documents.title,
      tcfQuestionId: vocabularyOccurrences.tcfQuestionId,
      tcfTestNumber: tcfSets.testNumber,
      tcfTestFree: tcfSets.free,
      tcfOrderIndex: tcfQuestions.orderIndex,
      surface: vocabularyOccurrences.surface,
      sentenceContext: vocabularyOccurrences.sentenceContext,
    })
    .from(vocabularyOccurrences)
    .leftJoin(documents, eq(vocabularyOccurrences.documentId, documents.id))
    .leftJoin(tcfQuestions, eq(vocabularyOccurrences.tcfQuestionId, tcfQuestions.id))
    .leftJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(
      and(
        eq(vocabularyOccurrences.userId, user.id),
        eq(vocabularyOccurrences.lemma, lemma),
      ),
    )
    .orderBy(desc(vocabularyOccurrences.createdAt));
  return {
    lemma: row.lemma,
    surface: row.surface,
    pos: row.pos,
    cefrLevel: row.cefrLevel,
    translation: row.translation,
    saved: row.savedAt != null,
    inNotebook: (await inNotebookLemmas(user.id, [row.lemma])).has(row.lemma),
    enriched: row.enrichedAt != null,
    inContext: row.inContext,
    examples: (row.examples as string[]) ?? [],
    conjugation: row.conjugation,
    richEntry: (row.richEntry as FrenchVocabEntry | null) ?? null,
    occurrences: occ.map((o) => ({
      sourceType: o.sourceType,
      documentId: o.documentId,
      documentTitle: o.documentTitle,
      tcfQuestionId: o.tcfQuestionId,
      tcfTestLabel: o.tcfTestNumber == null ? null : tcfTestLabel({ free: o.tcfTestFree ?? false, testNumber: o.tcfTestNumber }),
      tcfOrderIndex: o.tcfOrderIndex,
      surface: o.surface,
      sentenceContext: o.sentenceContext,
    })),
  };
}

/** This user's lemmas in the notebook, used by contexts without a document scope such as TCF drills. */
export async function getAllSavedLemmas(): Promise<string[]> {
  const user = await requireUser();
  return [...(await inNotebookLemmas(user.id))];
}

/** Lemmas met in this document that are in the user's notebook. */
export async function getSavedWordsByDocument(documentId: string): Promise<string[]> {
  const user = await requireUser();
  const rows = await db
    .selectDistinct({ lemma: vocabularyOccurrences.lemma })
    .from(vocabularyOccurrences)
    .where(and(eq(vocabularyOccurrences.userId, user.id), eq(vocabularyOccurrences.documentId, documentId)));
  return [...(await inNotebookLemmas(user.id, rows.map((r) => r.lemma)))];
}

async function assertLookupSource(userId: string, source: LookupSource, tcfScope: TcfAccess): Promise<void> {
  if (source.type === "reading") {
    const document = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, source.documentId), eq(documents.userId, userId)))
      .limit(1);
    if (document.length === 0) throw new Error("Document not found");
    return;
  }

  // Outside the caller's TCF scope a question reads exactly like an unknown one.
  if (tcfScope === "none") throw new Error("TCF question not found");
  const question = await db
    .select({ id: tcfQuestions.id })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfQuestions.id, source.tcfQuestionId), sampleSetCondition(tcfScope === "sample")))
    .limit(1);
  if (question.length === 0) throw new Error("TCF question not found");
}
