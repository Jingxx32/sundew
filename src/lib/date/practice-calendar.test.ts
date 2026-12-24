import assert from "node:assert/strict";
import test from "node:test";
import { countPracticeByDay } from "./practice-calendar";

test("puts practice on the learner's local day, across a clock change", () => {
  // Toronto leaves daylight-saving time on 2026-11-01, a 25-hour day.
  const days = countPracticeByDay(
    [
      { kind: "question", at: new Date("2026-10-31T03:59:59Z") }, // Oct 30, before the range
      { kind: "question", at: new Date("2026-11-01T03:59:59Z") }, // Oct 31, 23:59 EDT
      { kind: "question", at: new Date("2026-11-02T04:59:59Z") }, // Nov 1, 23:59 EST
      { kind: "word", at: new Date("2026-11-02T04:30:00Z") }, // Nov 1, 23:30 EST
      { kind: "question", at: new Date("2026-11-02T05:00:00Z") }, // Nov 2, midnight EST
      { kind: "question", at: new Date("2026-11-03T05:00:00Z") }, // Nov 3, after the range
    ],
    "2026-10-31",
    3,
    "America/Toronto",
  );
  assert.deepEqual(days, [
    { dateKey: "2026-10-31", counts: { question: 1 } },
    { dateKey: "2026-11-01", counts: { question: 1, word: 1 } },
    { dateKey: "2026-11-02", counts: { question: 1 } },
  ]);
});
