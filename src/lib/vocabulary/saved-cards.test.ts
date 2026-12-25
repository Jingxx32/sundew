import assert from "node:assert/strict";
import test from "node:test";
import { sortSavedCards, type SavedCard } from "./saved-cards";

const now = new Date("2026-12-24T12:00:00Z");
const daysFromNow = (days: number) => new Date(now.getTime() + days * 86_400_000);

function card(overrides: Partial<SavedCard> & { cardId: string }): SavedCard {
  return {
    gapId: null, deckEntryId: null, level: null, entryId: null,
    lemma: "mot", title: "mot — word", explanation: null, metIn: null,
    started: false, dueAt: now, ...overrides,
  };
}

test("a deck word saved twice waits once, and a started one is left to the deck", () => {
  const { waiting, due } = sortSavedCards(
    [
      card({ cardId: "a", deckEntryId: "d1" }),
      card({ cardId: "b", deckEntryId: "d1" }),
      card({ cardId: "c", deckEntryId: "d2", started: true, dueAt: daysFromNow(-1) }),
    ],
    now,
  );
  assert.deepEqual(waiting.map((c) => c.cardId), ["a"]);
  assert.deepEqual(due, []);
});

test("cards in no deck come due by themselves, longest overdue first", () => {
  const { waiting, due } = sortSavedCards(
    [
      card({ cardId: "a", started: true, dueAt: daysFromNow(-1) }),
      card({ cardId: "b", started: true, dueAt: daysFromNow(-7) }),
      card({ cardId: "c", started: true, dueAt: daysFromNow(1) }),
      card({ cardId: "d" }),
    ],
    now,
  );
  assert.deepEqual(waiting.map((c) => c.cardId), ["d"]);
  assert.deepEqual(due.map((c) => c.cardId), ["b", "a"]);
});
