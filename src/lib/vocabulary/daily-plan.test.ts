import assert from "node:assert/strict";
import test from "node:test";
import { mixLesson, planDay, splitLesson } from "./daily-plan";

const limits = { newPerDay: 10, totalPerDay: 80 };

test("new words keep their place, old words fill the rest of the day", () => {
  assert.deepEqual(planDay(limits, { newDone: 0, totalDone: 0, newAvailable: 1040, due: 15 }), { newWords: 10, oldWords: 15, oldWordsLeftOver: 0 });
  assert.deepEqual(planDay(limits, { newDone: 0, totalDone: 0, newAvailable: 1040, due: 100 }), { newWords: 10, oldWords: 70, oldWordsLeftOver: 30 });
  assert.deepEqual(planDay(limits, { newDone: 10, totalDone: 80, newAvailable: 1030, due: 30 }), { newWords: 0, oldWords: 0, oldWordsLeftOver: 30 });
  assert.deepEqual(planDay(limits, { newDone: 12, totalDone: 90, newAvailable: 5, due: 0 }), { newWords: 0, oldWords: 0, oldWordsLeftOver: 0 });
});

test("a day is split into lessons that all mix new and old words", () => {
  const lessons = (newWords: number, oldWords: number) => {
    const sizes: string[] = [];
    while (newWords + oldWords > 0) {
      const next = splitLesson({ newWords, oldWords });
      sizes.push(`${next.newWords}+${next.oldWords}`);
      newWords -= next.newWords;
      oldWords -= next.oldWords;
    }
    return sizes;
  };
  assert.deepEqual(lessons(10, 15), ["5+10", "5+5"]);
  assert.deepEqual(lessons(10, 0), ["5+0", "5+0"]);
  assert.deepEqual(lessons(10, 70), ["2+13", "2+13", "2+13", "2+13", "2+13", "0+5"]);
});

test("each new word is checked once, after other steps", () => {
  const order = (newWords: string[], oldWords: string[]) => mixLesson(newWords, oldWords).map((s) => `${s.activity}:${s.word}`).join(" ");
  assert.equal(
    order(["N1", "N2"], ["a", "b", "c"]),
    "learn:N1 review:a review:b learn:N2 review:c check:N1 check:N2",
  );
  assert.equal(order(["N1", "N2", "N3"], []), "learn:N1 learn:N2 check:N1 learn:N3 check:N2 check:N3");
  assert.equal(order([], ["a", "b"]), "review:a review:b");
});
