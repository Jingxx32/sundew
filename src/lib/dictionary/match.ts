/** Links bank words to dictionary entries and computes each entry's TCF stats. Pure. */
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
): { stats: Map<EntryKey, TcfStats>; unknown: Map<string, number> } {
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
  for (const q of questions) {
    const hit = new Set<EntryKey>();
    const missed = new Set<string>();
    for (const word of extractWords(q.texts.join("\n"))) {
      const whole = index.get(word);
      if (whole) {
        whole.forEach((k) => hit.add(k));
        continue;
      }
      const parts = word.includes("-") ? word.split("-").filter(Boolean) : [];
      const partHits = parts.map((p) => index.get(p));
      if (parts.length > 0 && partHits.every(Boolean)) partHits.forEach((s) => s!.forEach((k) => hit.add(k)));
      else missed.add(word);
    }
    for (const k of hit) {
      const prev = stats.get(k);
      const firstLevel = prev && LEVELS.indexOf(prev.firstLevel) <= LEVELS.indexOf(q.level) ? prev.firstLevel : q.level;
      stats.set(k, { firstLevel, questionCount: (prev?.questionCount ?? 0) + 1 });
    }
    for (const w of missed) unknown.set(w, (unknown.get(w) ?? 0) + 1);
  }
  return { stats, unknown };
}
