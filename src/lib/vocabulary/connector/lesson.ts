import "server-only";

import type { CefrLevel } from "@/lib/cefr";
import { mixLesson, planLesson, type LessonStep, type WordCounts } from "../daily-plan";
import type { DeckStudyCard, WordContent } from "../deck-card";
import { loadDeckDay, loadDeckOverview, loadLastStudiedLevel, loadStudyCards, type DeckDay } from "../deck-service";
import { sortSavedCards, type SavedCard } from "../saved-cards";
import { listOpenSavedCards, loadCardContents } from "../saved-words";

export type LessonWord = {
  /** The deck entry's id, or the notebook card's for a word in no deck. */
  id: string;
  word: string;
  /** Null for a tutor card without a dictionary entry. */
  content: WordContent | null;
  /** Set when the word is in the learner's notebook. */
  card: SavedCard | null;
};

export type Lesson = {
  level: CefrLevel;
  steps: LessonStep<LessonWord>[];
  day: DeckDay;
  /** Notebook words not taught yet. */
  savedWaiting: number;
  /** Due words of this level that do not fit in today's limit. */
  oldWordsLeftOver: number;
  dueInOtherLevels: { level: CefrLevel; due: number }[];
};

/**
 * The next lesson of one level, with the learner's notebook words of any level: its share of today's
 * plan, or the amounts the learner asked for. Null when there is no level to go by.
 */
export async function loadLesson(
  userId: string,
  { level: askedLevel, ...asked }: { level?: CefrLevel } & Partial<WordCounts>,
): Promise<Lesson | null> {
  const level = askedLevel ?? (await loadLastStudiedLevel(userId));
  if (!level) return null;

  const [{ levels }, day, cards] = await Promise.all([
    loadDeckOverview(userId),
    loadDeckDay(userId),
    listOpenSavedCards(userId),
  ]);
  const { waiting, due: dueCards } = sortSavedCards(cards, new Date());
  const deck = levels.find((l) => l.level === level)!;
  const amounts = planLesson(
    day.limits,
    {
      ...day,
      newAvailable: deck.newCount - waiting.filter((card) => card.level === level).length,
      savedAvailable: waiting.length,
      due: deck.due + dueCards.length,
    },
    asked,
  );

  const savedCards = waiting.slice(0, amounts.savedWords);
  const oldCards = dueCards.slice(0, amounts.oldWords);
  const deckIds = (list: SavedCard[]) => list.flatMap((card) => card.deckEntryId ?? []);
  const load = (limit: number, params: Omit<Parameters<typeof loadStudyCards>[1], "limit">) =>
    limit > 0 ? loadStudyCards(userId, { ...params, limit }) : Promise.resolve([]);
  const savedIds = deckIds(savedCards);
  const [newWords, savedDeckWords, oldDeckWords, contents] = await Promise.all([
    load(amounts.newWords, { level, mode: "learn", skipDeckEntryIds: deckIds(waiting) }),
    load(savedIds.length, { mode: "learn", deckEntryIds: savedIds }),
    load(amounts.oldWords - oldCards.length, { level, mode: "review" }),
    loadCardContents([...savedCards, ...oldCards].filter((card) => !card.deckEntryId)),
  ]);

  const cardByDeckId = new Map<string, SavedCard>();
  for (const card of cards) {
    if (card.deckEntryId && !cardByDeckId.has(card.deckEntryId)) cardByDeckId.set(card.deckEntryId, card);
  }
  const fromDeck = (word: DeckStudyCard): LessonWord => ({
    id: word.deckEntryId, word: word.lemma, content: word, card: cardByDeckId.get(word.deckEntryId) ?? null,
  });
  const fromCard = (card: SavedCard): LessonWord => ({
    id: card.cardId, word: card.lemma, content: contents.get(card.cardId) ?? null, card,
  });
  const savedDeckWordById = new Map(savedDeckWords.map((word) => [word.deckEntryId, word]));

  return {
    level,
    steps: mixLesson(
      newWords.map(fromDeck),
      savedCards.flatMap((card) => {
        if (!card.deckEntryId) return [fromCard(card)];
        const word = savedDeckWordById.get(card.deckEntryId);
        return word ? [fromDeck(word)] : [];
      }),
      [...oldCards.map(fromCard), ...oldDeckWords.map(fromDeck)],
    ),
    day,
    savedWaiting: waiting.length,
    oldWordsLeftOver: amounts.oldWordsLeftOver,
    dueInOtherLevels: levels.filter((l) => l.level !== level && l.due > 0).map((l) => ({ level: l.level, due: l.due })),
  };
}
