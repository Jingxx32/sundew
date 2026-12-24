import assert from "node:assert/strict";
import test from "node:test";
import { nextIntervals, scheduleReview, type DeckMemory, type DeckRating } from "./memory";

const DAY = 86_400_000;
const start = new Date("2026-12-24T12:00:00Z");
const unseen: DeckMemory = { stability: null, difficulty: null, dueAt: null, lastReviewedAt: null, lapseCount: 0 };

/** Rates a new word each time it comes due and lists the intervals. */
function intervals(ratings: DeckRating[]): number[] {
  let memory = unseen;
  let now = start;
  return ratings.map((rating) => {
    const next = scheduleReview(memory, rating, now);
    memory = { ...next, lastReviewedAt: now, lapseCount: 0 };
    now = next.dueAt;
    return next.intervalDays;
  });
}

test("intervals follow FSRS with Anki's default 90% retention", () => {
  assert.deepEqual(intervals(["good", "good", "good", "good"]), [3, 14, 57, 196]);
  assert.deepEqual(intervals(["again", "good", "good", "good", "good"]), [1, 3, 8, 22, 54]);
  assert.deepEqual(intervals(["good", "good", "good", "again", "good", "good"]), [3, 14, 57, 3, 8, 19]);
});

test("a word is mastered from a 21-day interval, stays due, and a miss undoes it", () => {
  const mastered = scheduleReview({ stability: 14, difficulty: 2.1, dueAt: start, lastReviewedAt: new Date(start.getTime() - 14 * DAY), lapseCount: 0 }, "good", start);
  assert.equal(mastered.status, "mastered");
  assert.equal(mastered.dueAt.getTime(), start.getTime() + mastered.intervalDays * DAY);
  const missed = scheduleReview({ ...mastered, lastReviewedAt: start, lapseCount: 0 }, "again", mastered.dueAt);
  assert.equal(missed.status, "learning");
});

test("a word from the old fixed steps continues from the interval it had", () => {
  const old: DeckMemory = { ...unseen, dueAt: start, lastReviewedAt: new Date(start.getTime() - 4 * DAY) };
  assert.deepEqual(nextIntervals(old, start), { again: 1, hard: 13, good: 19, easy: 32 });
  assert.ok(nextIntervals({ ...old, lapseCount: 1 }, start).good < 19);
});

test("a word only marked as learning on the site is still new", () => {
  assert.deepEqual(nextIntervals({ ...unseen, dueAt: start, lastReviewedAt: start }, start), nextIntervals(unseen, start));
});
