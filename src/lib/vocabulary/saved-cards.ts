import type { CefrLevel } from "@/lib/cefr";

/** Pure rules for notebook words taught by the connector. No db imports, so node:test can load it. */

/** One active vocabulary card of the notebook, with the state of the schedule it uses. */
export type SavedCard = {
  cardId: string;
  /** The word-review gap that schedules the card; null when the card has its own schedule. */
  gapId: string | null;
  /** Set when the word is in a leveled deck: the deck progress schedules it then. */
  deckEntryId: string | null;
  level: CefrLevel | null;
  entryId: string | null;
  lemma: string;
  title: string;
  explanation: string | null;
  /** The sentence the learner met the word in. */
  metIn: string | null;
  /** Rated at least once in the schedule it uses. */
  started: boolean;
  dueAt: Date;
};

/**
 * Splits cards, given newest first, into the ones still to teach and the ones due again. Deck words
 * come due with their level, so only cards that are in no deck are listed as due, longest overdue first.
 */
export function sortSavedCards(cards: SavedCard[], now: Date): { waiting: SavedCard[]; due: SavedCard[] } {
  const seen = new Set<string>();
  const waiting = cards.filter((card) => {
    if (card.started) return false;
    if (card.deckEntryId === null) return true;
    if (seen.has(card.deckEntryId)) return false;
    seen.add(card.deckEntryId);
    return true;
  });
  const due = cards
    .filter((card) => card.deckEntryId === null && card.started && card.dueAt <= now)
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  return { waiting, due };
}
