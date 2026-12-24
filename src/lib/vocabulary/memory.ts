import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from "ts-fsrs";

/** Pure scheduling for deck words: FSRS, the algorithm Anki uses. No db imports, so node:test can load it. */

export const DECK_RATINGS = ["again", "hard", "good", "easy"] as const;
export type DeckRating = (typeof DECK_RATINGS)[number];

/** What is stored about one word, with dates as calendar days. All null for a word never rated. */
export type DeckMemory = {
  stability: number | null;
  difficulty: number | null;
  dueAt: Date | null;
  lastReviewedAt: Date | null;
  lapseCount: number;
};

export type ScheduledReview = {
  stability: number;
  difficulty: number;
  dueAt: Date;
  intervalDays: number;
  status: "learning" | "mastered";
};

/** Anki calls a card "mature" from this interval. */
const MASTERED_DAYS = 21;
const DAY_MS = 86_400_000;

const GRADES: Record<DeckRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/** Anki's default parameters and retention. Whole days only, and no random spread, so buttons show the real interval. */
const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: false });

/**
 * Words graded with the old fixed steps have no FSRS values: the interval they were given
 * stands in for stability, and a first "good" (or "again", if ever missed) for difficulty.
 */
function toCard(memory: DeckMemory, now: Date): Card {
  const empty = createEmptyCard(now);
  const { dueAt, lastReviewedAt } = memory;
  if (!lastReviewedAt) return empty;

  let { stability, difficulty } = memory;
  if (stability === null || difficulty === null) {
    const interval = dueAt ? Math.round((dueAt.getTime() - lastReviewedAt.getTime()) / DAY_MS) : 0;
    if (interval < 1) return empty;
    stability = interval;
    difficulty = scheduler.next(empty, now, memory.lapseCount > 0 ? Rating.Again : Rating.Good).card.difficulty;
  }
  return { ...empty, state: State.Review, stability, difficulty, due: dueAt ?? now, last_review: lastReviewedAt };
}

export function scheduleReview(memory: DeckMemory, rating: DeckRating, now: Date): ScheduledReview {
  const { card } = scheduler.next(toCard(memory, now), now, GRADES[rating]);
  return {
    stability: card.stability,
    difficulty: card.difficulty,
    dueAt: card.due,
    intervalDays: card.scheduled_days,
    status: card.scheduled_days >= MASTERED_DAYS ? "mastered" : "learning",
  };
}

/** Days until the next review for each rating, for the button labels. */
export function nextIntervals(memory: DeckMemory, now: Date): Record<DeckRating, number> {
  const days = (rating: DeckRating) => scheduleReview(memory, rating, now).intervalDays;
  return { again: days("again"), hard: days("hard"), good: days("good"), easy: days("easy") };
}
