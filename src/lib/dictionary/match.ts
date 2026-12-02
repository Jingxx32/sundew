/** Links bank words to dictionary entries and computes each entry's TCF stats. Pure. */
import { sql, type SQL } from "drizzle-orm";
import { dictionaryEntries } from "../db/schema";
import { extractWords, type BankQuestion } from "./bank-words";
import type { EntryDraft, FormDraft } from "./wiktionary";

export type EntryKey = string;
export type TcfStats = { firstLevel: BankQuestion["level"]; questionCount: number };

const LEVELS: BankQuestion["level"][] = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** Columns an import may overwrite on conflict; AI extras and provenance are never touched. */
export const IMPORT_UPDATE_COLUMNS: readonly string[] = [
  "gender", "ipa", "audio", "senses", "synonyms", "derived", "tcf_first_level", "tcf_question_count", "updated_at",
];

export const entryKey = (e: Pick<EntryDraft, "lemma" | "pos" | "etymology">): EntryKey => `${e.lemma}|${e.pos}|${e.etymology}`;

export function matchBank(
  questions: BankQuestion[],
  entries: EntryDraft[],
  forms: FormDraft[],
): { stats: Map<EntryKey, TcfStats>; unknown: Map<string, number>; surfaces: Map<string, TcfStats> } {
  const byLemmaPos = new Map<string, EntryKey[]>();
  const index = new Map<string, Set<EntryKey>>();
  const add = (word: string, keys: EntryKey[]) => {
    const set = index.get(word) ?? new Set<EntryKey>();
    for (const k of keys) set.add(k);
    index.set(word, set);
  };
  for (const e of entries) {
    const lp = `${e.lemma}|${e.pos}`;
    byLemmaPos.set(lp, [...(byLemmaPos.get(lp) ?? []), entryKey(e)]);
  }
  for (const e of entries) add(e.lemma, byLemmaPos.get(`${e.lemma}|${e.pos}`)!);
  for (const f of forms) {
    const keys = byLemmaPos.get(`${f.lemma}|${f.pos}`);
    if (keys) add(f.form, keys);
  }

  const stats = new Map<EntryKey, TcfStats>();
  const unknown = new Map<string, number>();
  const surfaces = new Map<string, TcfStats>();
  const credit = <K>(map: Map<K, TcfStats>, key: K, level: BankQuestion["level"]) => {
    const prev = map.get(key);
    const firstLevel = prev && LEVELS.indexOf(prev.firstLevel) <= LEVELS.indexOf(level) ? prev.firstLevel : level;
    map.set(key, { firstLevel, questionCount: (prev?.questionCount ?? 0) + 1 });
  };
  for (const q of questions) {
    const hit = new Set<EntryKey>();
    const missed = new Set<string>();
    for (const word of extractWords(q.texts.join("\n"))) {
      const whole = index.get(word);
      if (whole) {
        whole.forEach((k) => hit.add(k));
        credit(surfaces, word, q.level);
        continue;
      }
      // "a-t-elle": the euphonic t is not a word.
      const parts = word.includes("-") ? word.split("-").filter((p) => p && p !== "t") : [];
      const partHits = parts.map((p) => index.get(p));
      if (parts.length > 0 && partHits.every(Boolean)) {
        partHits.forEach((s) => s!.forEach((k) => hit.add(k)));
        credit(surfaces, word, q.level);
      } else missed.add(word);
    }
    for (const k of hit) credit(stats, k, q.level);
    for (const w of missed) unknown.set(w, (unknown.get(w) ?? 0) + 1);
  }
  return { stats, unknown, surfaces };
}

const camel = (c: string) => c.replace(/_(\w)/g, (_, x: string) => x.toUpperCase());

/**
 * The `set` of the import's upsert: Wiktionary fields and TCF stats from the new row,
 * and `ai_filled_at` cleared when the senses changed, so `dict:fill` re-fills an entry
 * whose `senseOrder` no longer matches. AI extras themselves stay until replaced.
 */
export function importConflictSet(): Record<string, SQL> {
  const set: Record<string, SQL> = {};
  for (const c of IMPORT_UPDATE_COLUMNS) set[camel(c)] = c === "updated_at" ? sql`now()` : sql.raw(`excluded."${c}"`);
  set.aiFilledAt = sql`case when ${dictionaryEntries.senses} is distinct from excluded."senses" then null else ${dictionaryEntries.aiFilledAt} end`;
  return set;
}

/**
 * Follows form-of links ("devenue" → "devenu" → "devenir") to lemma/POS pairs that have
 * an entry. Keys are `lemma|pos`; links stay within one POS.
 */
export function resolveRoots(start: string, edges: Map<string, string[]>, entryLemmas: Set<string>, maxHops = 3): string[] {
  const roots = new Set<string>();
  const pos = start.slice(start.lastIndexOf("|") + 1);
  let frontier = [start];
  const seen = new Set<string>();
  for (let hop = 0; hop <= maxHops && frontier.length > 0; hop++) {
    const next: string[] = [];
    for (const key of frontier) {
      if (seen.has(key)) continue;
      seen.add(key);
      if (entryLemmas.has(key)) {
        roots.add(key);
        continue;
      }
      for (const target of edges.get(key) ?? []) next.push(`${target}|${pos}`);
    }
    frontier = next;
  }
  return [...roots];
}
