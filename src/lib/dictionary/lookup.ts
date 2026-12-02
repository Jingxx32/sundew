import "server-only";

import { desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { dictionaryEntries, dictionaryForms, dictionarySurfaceStats } from "@/lib/db/schema";
import { isKnownVerb } from "@/lib/conjugation/source";
import { groupAndRank, orderedSenses } from "./rank";
import { normWord } from "./wiktionary";
import type { DictAiExtras, DictAudio, DictEntrySource, DictSense } from "./types";

export type DictionaryEntryView = {
  id: string;
  lemma: string;
  pos: string;
  gender: string | null;
  ipa: string | null;
  audio: DictAudio[];
  senses: DictSense[];
  synonyms: string[];
  derived: string[];
  tcfFirstLevel: string | null;
  matchedAs: string[];
  aiExtras: DictAiExtras | null;
  source: DictEntrySource;
  isVerb: boolean;
};

export type DictionaryLookup = {
  query: string;
  surface: { questionCount: number; firstLevel: string } | null;
  entries: DictionaryEntryView[];
  via: "form" | "gloss" | "none";
};

const ELISION = /^(?:jusqu|lorsqu|puisqu|quoiqu|qu|l|d|j|n|s|c|m|t)'/;
const GLOSS_LIMIT = 8;

/** The key a typed or selected word is looked up by: normalised, elision stripped ("l’homme" → "homme"). */
export function lookupKey(query: string): string {
  const word = normWord(query);
  const stripped = word.replace(ELISION, "");
  return stripped.length > 0 ? stripped : word;
}

const toView = (e: typeof dictionaryEntries.$inferSelect, matchedAs: string[]): DictionaryEntryView => ({
  id: e.id,
  lemma: e.lemma,
  pos: e.pos,
  gender: e.gender,
  ipa: e.ipa,
  audio: e.audio,
  senses: orderedSenses(e.senses, e.aiExtras),
  synonyms: e.synonyms,
  derived: e.derived,
  tcfFirstLevel: e.tcfFirstLevel,
  matchedAs,
  aiExtras: e.aiExtras,
  source: e.source,
  isVerb: e.pos === "verb" && isKnownVerb(e.lemma),
});

export async function findEntries(query: string): Promise<DictionaryLookup> {
  const key = lookupKey(query);
  const [rows, [surface]] = await Promise.all([
    db
      .select({ entry: dictionaryEntries, description: dictionaryForms.description })
      .from(dictionaryForms)
      .innerJoin(dictionaryEntries, eq(dictionaryEntries.id, dictionaryForms.entryId))
      .where(eq(dictionaryForms.form, key)),
    db.select().from(dictionarySurfaceStats).where(eq(dictionarySurfaceStats.form, key)).limit(1),
  ]);
  const surfaceStat = surface ? { questionCount: surface.questionCount, firstLevel: surface.firstLevel } : null;

  if (rows.length > 0) {
    const byId = new Map(rows.map((r) => [r.entry.id, r.entry]));
    const ranked = groupAndRank(
      rows.map((r) => ({
        entryId: r.entry.id,
        lemma: r.entry.lemma,
        pos: r.entry.pos,
        senses: r.entry.senses,
        tcfQuestionCount: r.entry.tcfQuestionCount,
        description: r.description,
      })),
    );
    return { query: key, surface: surfaceStat, entries: ranked.map((r) => toView(byId.get(r.entryId)!, r.matchedAs)), via: "form" };
  }

  // No French form matched: treat it as an English word and search the glosses.
  if (/^[a-z][a-z' -]*$/.test(key)) {
    const pattern = `\\m${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\M`;
    const hits = await db
      .select()
      .from(dictionaryEntries)
      .where(sql`exists (select 1 from jsonb_array_elements(${dictionaryEntries.senses}) s where s->>'gloss' ~* ${pattern})`)
      .orderBy(desc(dictionaryEntries.tcfQuestionCount))
      .limit(GLOSS_LIMIT);
    if (hits.length > 0) return { query: key, surface: null, entries: hits.map((e) => toView(e, [])), via: "gloss" };
  }
  return { query: key, surface: surfaceStat, entries: [], via: "none" };
}

/** Re-reads entries after a write (AI extras, a new AI entry). */
export async function entriesByIds(ids: string[]): Promise<DictionaryEntryView[]> {
  if (ids.length === 0) return [];
  const rows = await db.select().from(dictionaryEntries).where(inArray(dictionaryEntries.id, ids));
  return rows.map((e) => toView(e, []));
}
