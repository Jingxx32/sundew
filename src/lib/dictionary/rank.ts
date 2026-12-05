/** Ordering and display helpers for dictionary look-ups. Pure. */
import type { DictAiExtras, DictSense } from "./types";

export type LookupRow = {
  entryId: string;
  lemma: string;
  pos: string;
  senses: DictSense[];
  tcfQuestionCount: number;
  description: string;
};

/** Senses carrying only these tags make an entry a marginal reading of the form. */
const MARGINAL_TAGS = ["literary", "archaic", "obsolete", "rare", "dated", "Quebec", "Louisiana", "colloquial", "slang"];

const isMarginal = (senses: DictSense[]) =>
  senses.length > 0 && senses.every((s) => s.tags.some((t) => MARGINAL_TAGS.includes(t)));

/** Function words win ties: "pendant" reads as the preposition before the adjective or noun. */
const FUNCTION_POS = ["prep", "conj", "adv", "pron", "det", "article"];

/**
 * One item per entry with its matched form descriptions (deduped). Plain entries first; then a
 * headword ahead of a verb matched only as its present participle ("devant" before devoir, which
 * the verb's all-forms TCF count would otherwise win); then by TCF count; then function words.
 */
export function groupAndRank(rows: LookupRow[]): { entryId: string; matchedAs: string[] }[] {
  const byEntry = new Map<string, { row: LookupRow; matchedAs: string[] }>();
  for (const row of rows) {
    const item = byEntry.get(row.entryId) ?? { row, matchedAs: [] };
    if (!item.matchedAs.includes(row.description)) item.matchedAs.push(row.description);
    byEntry.set(row.entryId, item);
  }
  const items = [...byEntry.values()];
  const hasHeadword = items.some((i) => i.matchedAs.includes("dictionary form"));
  const participleOnly = (i: (typeof items)[number]) =>
    hasHeadword && i.matchedAs.every((d) => d.startsWith("present participle"));
  const functionWord = (i: (typeof items)[number]) => FUNCTION_POS.includes(i.row.pos);
  return items
    .sort(
      (a, b) =>
        Number(isMarginal(a.row.senses)) - Number(isMarginal(b.row.senses)) ||
        Number(participleOnly(a)) - Number(participleOnly(b)) ||
        b.row.tcfQuestionCount - a.row.tcfQuestionCount ||
        Number(functionWord(b)) - Number(functionWord(a)),
    )
    .map(({ row, matchedAs }) => ({ entryId: row.entryId, matchedAs }));
}

/** Senses in the AI's order when it is valid for these senses; otherwise Wiktionary's order. */
export function orderedSenses(senses: DictSense[], extras: DictAiExtras | null): DictSense[] {
  const order = extras?.senseOrder ?? [];
  const valid = order.length === senses.length && order.every((i) => i >= 0 && i < senses.length) && new Set(order).size === senses.length;
  return valid ? order.map((i) => senses[i]) : senses;
}

/** "LL-Q150 (fra)-GrandCelinien-livre.wav" → "GrandCelinien" (Lingua Libre speaker); others → "Wikimedia Commons". */
export function audioCredit(file: string): string {
  return /^LL-Q\d+ \([a-z]+\)-([^-]+)-/.exec(file)?.[1] ?? "Wikimedia Commons";
}
