import type { NotebookListItem } from "@/lib/tcf/notebook/queries";
import type { NotebookListCard } from "./notebook-list";

/** Serialisable cards for `NotebookList`; due-ness is decided here, once, on the server. */
export function toListCards(items: NotebookListItem[]): NotebookListCard[] {
  const now = Date.now();
  return items.map((c) => ({ ...c, dueAt: c.dueAt.toISOString(), isDue: c.dueAt.getTime() <= now }));
}
