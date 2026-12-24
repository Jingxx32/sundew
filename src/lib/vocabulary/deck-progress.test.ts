import assert from "node:assert/strict";
import test from "node:test";
import { intervalDays, learnedByDay, wordStage } from "./deck-progress";

test("a word's stage follows its interval, and a word marked known unstudied is kept apart", () => {
  const learning = (intervalDays: number) => wordStage({ status: "learning", reviewCount: 3, intervalDays });
  assert.deepEqual([learning(0), learning(6), learning(7), learning(20)], ["justLearned", "justLearned", "settling", "settling"]);
  assert.equal(wordStage({ status: "mastered", reviewCount: 0, intervalDays: 0 }), "mastered");
  assert.equal(wordStage({ status: "known", reviewCount: 1, intervalDays: 0 }), "alreadyKnew");
  assert.equal(wordStage({ status: "known", reviewCount: 2, intervalDays: 0 }), "mastered");

  // Words come due at the start of a day, so 6 days and an hour is the 7th day.
  assert.equal(intervalDays(new Date("2026-12-24T23:00:00Z"), new Date("2026-12-31T00:00:00Z")), 7);
  assert.equal(intervalDays(new Date("2026-12-24T23:00:00Z"), null), 0);
});

test("learnedByDay adds up words by local day and keeps days without any", () => {
  const startedAt = ["2026-12-20T15:00:00Z", "2026-12-18T03:00:00Z", "2026-12-18T15:00:00Z"].map((at) => new Date(at));
  assert.deepEqual(learnedByDay(startedAt, "2026-12-21", "America/Toronto"), [
    { dateKey: "2026-12-17", total: 1 },
    { dateKey: "2026-12-18", total: 2 },
    { dateKey: "2026-12-19", total: 2 },
    { dateKey: "2026-12-20", total: 3 },
    { dateKey: "2026-12-21", total: 3 },
  ]);
  assert.deepEqual(learnedByDay([], "2026-12-21", "UTC"), []);
});
