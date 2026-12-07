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
 * Verbs whose forms are read as the verb even where they spell another headword: "est" is être,
 * "a" avoir, "va" aller, "fait" faire, "été" être. Every other verb loses such a form to the headword.
 */
const COMMON_VERBS = new Set(["être", "avoir", "aller", "faire", "dire"]);

/**
 * One item per entry with its matched form descriptions (deduped). Plain entries first; then, when
 * the form is itself a headword, the headword ahead of a verb or noun that only inflects to it
 * ("bouche" before boucher, "comme" before commer, "mais" before the plural of mai): an entry's TCF
 * count covers all its forms, so the verb collects every "bouche" in the texts. A common verb
 * (COMMON_VERBS) keeps its forms, unless matched only as its present participle ("devant" before
 * devoir). An adjective that inflects to the headword yields too when it is a verb's participle,
 * which a verb row then names ("feminine singular of parti"): "partie" before parti, "données"
 * before donné. Plain adjectives keep their forms ("bonne" is bon). Then by TCF count; then
 * function words.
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
  const participleOf = (lemma: string) =>
    items.some((v) => v.row.pos === "verb" && v.matchedAs.some((d) => d.endsWith(` of ${lemma}`)));
  const inflectsToHeadword = (i: (typeof items)[number]) => {
    if (!hasHeadword || i.matchedAs.includes("dictionary form")) return false;
    if (i.matchedAs.every((d) => d.startsWith("present participle"))) return true;
    if (i.row.pos === "adj") return participleOf(i.row.lemma);
    return i.row.pos === "noun" || (i.row.pos === "verb" && !COMMON_VERBS.has(i.row.lemma));
  };
  // When the headword's own senses are marginal ("données" is tagged rare), the verb and its
  // participle still come after a noun that inflects to the form (donnée, "datum").
  const verbal = (i: (typeof items)[number]) => inflectsToHeadword(i) && (i.row.pos === "verb" || i.row.pos === "adj");
  const functionWord = (i: (typeof items)[number]) => FUNCTION_POS.includes(i.row.pos);
  return items
    .sort(
      (a, b) =>
        Number(isMarginal(a.row.senses)) - Number(isMarginal(b.row.senses)) ||
        Number(inflectsToHeadword(a)) - Number(inflectsToHeadword(b)) ||
        Number(verbal(a)) - Number(verbal(b)) ||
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
