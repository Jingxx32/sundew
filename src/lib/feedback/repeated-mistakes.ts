/**
 * Which of an essay's mistakes the learner also made in earlier essays. Pure: the
 * feedback page loads the rows (repeated-mistakes-query.ts) and renders the result.
 * Spec: docs/superpowers/specs/2026-12-13-repeated-mistake-card-design.md
 */
import {
  ERROR_TAXONOMY,
  RETIRED_SUBCATEGORIES,
  categoryOfSubcategory,
  type ErrorCategory,
  type ErrorSubcategory,
} from "@/lib/taxonomy";

/** Only the most recent earlier essays count. */
export const EARLIER_ESSAY_LIMIT = 10;
/** A leaf must appear in at least this many earlier essays to be a repeat. */
export const MIN_EARLIER_ESSAYS = 2;
export const MAX_REMINDERS = 2;

export type MistakeRow = {
  submissionId: string;
  subcategory: string;
  original: string;
  correction: string;
  spanStart: number;
};

export type RepeatedMistake = {
  category: ErrorCategory;
  subcategory: ErrorSubcategory;
  label: string;
  /** Earlier essays with the leaf + 1. */
  essayNumber: number;
  thisTime: { original: string };
  lastTime: { original: string; correction: string };
};

/** The essay's first error of the leaf by position. */
const firstByPosition = (rows: MistakeRow[]) =>
  rows.reduce((a, b) => (b.spanStart < a.spanStart ? b : a));

/** earlierIds: earlier essays, newest first. */
export function pickRepeatedMistakes(input: {
  currentId: string;
  earlierIds: string[];
  rows: MistakeRow[];
}): RepeatedMistake[] {
  const earlier = input.earlierIds.slice(0, EARLIER_ESSAY_LIMIT);
  const recency = new Map(earlier.map((id, i) => [id, i]));

  // leaf → submission id → that essay's rows of the leaf
  const byLeaf = new Map<string, Map<string, MistakeRow[]>>();
  for (const row of input.rows) {
    if (row.submissionId !== input.currentId && !recency.has(row.submissionId))
      continue;
    const leaf =
      RETIRED_SUBCATEGORIES[row.subcategory]?.subcategory ?? row.subcategory;
    if (categoryOfSubcategory(leaf) === null) continue;
    const essays = byLeaf.get(leaf) ?? new Map<string, MistakeRow[]>();
    essays.set(row.submissionId, [
      ...(essays.get(row.submissionId) ?? []),
      row,
    ]);
    byLeaf.set(leaf, essays);
  }

  const candidates: { item: RepeatedMistake; newest: number }[] = [];
  for (const [leaf, essays] of byLeaf) {
    const current = essays.get(input.currentId);
    if (!current) continue;
    const earlierWithLeaf = [...essays.keys()]
      .filter((id) => id !== input.currentId)
      .sort((a, b) => recency.get(a)! - recency.get(b)!);
    if (earlierWithLeaf.length < MIN_EARLIER_ESSAYS) continue;
    const category = categoryOfSubcategory(leaf)!;
    const last = firstByPosition(essays.get(earlierWithLeaf[0])!);
    candidates.push({
      newest: recency.get(earlierWithLeaf[0])!,
      item: {
        category,
        subcategory: leaf as ErrorSubcategory,
        label: (
          ERROR_TAXONOMY[category].subcategories as Record<string, string>
        )[leaf],
        essayNumber: earlierWithLeaf.length + 1,
        thisTime: { original: firstByPosition(current).original },
        lastTime: { original: last.original, correction: last.correction },
      },
    });
  }

  return candidates
    .sort(
      (a, b) => b.item.essayNumber - a.item.essayNumber || a.newest - b.newest,
    )
    .slice(0, MAX_REMINDERS)
    .map((c) => c.item);
}
