import type { Tache } from "./constants";

/** The bank's current filter: a category, optionally narrowed to one tag. */
export type BankFilter = { category: string; tag?: string } | null;

/** The bank page URL for a Tâche, filter and task; shared by the server page and its client parts. */
export function bankHref(tache: Tache, filter: BankFilter, q?: string): string {
  const params = new URLSearchParams({ tache: String(tache) });
  if (filter) params.set("cat", filter.category);
  if (filter?.tag) params.set("tag", filter.tag);
  if (q) params.set("q", q);
  return `/tcf/writing/bank?${params}`;
}
