/**
 * Lemma → dictionary entry id, for notebook word records. Not "server-only": the sample
 * workspace and the backfill script call it outside Next.
 */
import { desc, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { dictionaryEntries } from "@/lib/db/schema";
import type { Dbx } from "@/lib/account/delete";

const key = (lemma: string) => lemma.normalize("NFC").trim().toLowerCase();

/**
 * Maps each lemma (keyed lowercased, NFC, trimmed) to one dictionary entry: the one met in the
 * most TCF questions when several share the lemma. Lemmas without an entry are absent.
 */
export async function entryIdsForLemmas(lemmas: string[], dbx: Dbx = db): Promise<Map<string, string>> {
  const keys = [...new Set(lemmas.map(key).filter(Boolean))];
  const found = new Map<string, string>();
  if (keys.length === 0) return found;
  const rows = await dbx
    .select({ id: dictionaryEntries.id, lemma: dictionaryEntries.lemma })
    .from(dictionaryEntries)
    .where(inArray(sql`lower(${dictionaryEntries.lemma})`, keys))
    .orderBy(desc(dictionaryEntries.tcfQuestionCount));
  for (const r of rows) {
    const k = key(r.lemma);
    if (!found.has(k)) found.set(k, r.id);
  }
  return found;
}

export { key as lemmaKey };
