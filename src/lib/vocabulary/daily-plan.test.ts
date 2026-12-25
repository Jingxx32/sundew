import assert from "node:assert/strict";
import test from "node:test";
import { mixLesson, planDay, planLesson, splitLesson } from "./daily-plan";

const limits = { newPerDay: 10, totalPerDay: 80 };

test("new words keep their place, old words fill the rest of the day", () => {
  const day = { newDone: 0, savedDone: 0, totalDone: 0, newAvailable: 1040, savedAvailable: 0 };
  const none = { savedWords: 0 };
  assert.deepEqual(planDay(limits, { ...day, due: 15 }), { ...none, newWords: 10, oldWords: 15, oldWordsLeftOver: 0 });
  assert.deepEqual(planDay(limits, { ...day, due: 100 }), { ...none, newWords: 10, oldWords: 70, oldWordsLeftOver: 30 });
  assert.deepEqual(planDay(limits, { ...day, newDone: 10, totalDone: 80, due: 30 }), { ...none, newWords: 0, oldWords: 0, oldWordsLeftOver: 30 });
  assert.deepEqual(planDay(limits, { ...day, newDone: 12, totalDone: 90, newAvailable: 5, due: 0 }), { ...none, newWords: 0, oldWords: 0, oldWordsLeftOver: 0 });
});

test("saved words get their own places, after new words and before old ones", () => {
  const day = { newDone: 0, savedDone: 0, totalDone: 0, newAvailable: 1040, savedAvailable: 200 };
  assert.deepEqual(planDay(limits, { ...day, due: 15 }), { newWords: 10, savedWords: 10, oldWords: 15, oldWordsLeftOver: 0 });
  assert.deepEqual(planDay(limits, { ...day, due: 100 }), { newWords: 10, savedWords: 10, oldWords: 60, oldWordsLeftOver: 40 });
  assert.deepEqual(planDay(limits, { ...day, totalDone: 75, due: 30 }), { newWords: 5, savedWords: 0, oldWords: 0, oldWordsLeftOver: 30 });
  assert.deepEqual(
    planDay(limits, { ...day, newDone: 10, savedDone: 4, totalDone: 14, savedAvailable: 3, due: 0 }),
    { newWords: 0, savedWords: 3, oldWords: 0, oldWordsLeftOver: 0 },
  );
});

/** Every lesson of a day, as new+saved+old. */
function lessons(newWords: number, savedWords: number, oldWords: number): string[] {
  const sizes: string[] = [];
  while (newWords + savedWords + oldWords > 0) {
    const next = splitLesson({ newWords, savedWords, oldWords });
    sizes.push(`${next.newWords}+${next.savedWords}+${next.oldWords}`);
    newWords -= next.newWords;
    savedWords -= next.savedWords;
    oldWords -= next.oldWords;
  }
  return sizes;
}

test("a day is split into lessons that all mix new and old words", () => {
  assert.deepEqual(lessons(10, 0, 15), ["5+0+10", "5+0+5"]);
  assert.deepEqual(lessons(10, 0, 0), ["5+0+0", "5+0+0"]);
  assert.deepEqual(lessons(10, 0, 70), ["2+0+13", "2+0+13", "2+0+13", "2+0+13", "2+0+13", "0+0+5"]);
});

test("a lesson shares its five words to learn between new and saved", () => {
  assert.deepEqual(lessons(10, 10, 15), ["3+2+10", "2+3+5", "3+2+0", "2+3+0"]);
});

const freshDay = { newDone: 0, savedDone: 0, totalDone: 0, newAvailable: 1040, savedAvailable: 200, due: 15 };

test("an amount of one kind of new word leaves the other out", () => {
  const amounts = (asked: Parameters<typeof planLesson>[2]) => planLesson(limits, freshDay, asked);
  assert.deepEqual(amounts({}), { newWords: 3, savedWords: 2, oldWords: 10, oldWordsLeftOver: 0 });
  assert.deepEqual(amounts({ savedWords: 12 }), { newWords: 0, savedWords: 12, oldWords: 3, oldWordsLeftOver: 0 });
  assert.deepEqual(amounts({ newWords: 5, savedWords: 10 }), { newWords: 5, savedWords: 10, oldWords: 0, oldWordsLeftOver: 0 });
  assert.deepEqual(amounts({ oldWords: 0 }), { newWords: 3, savedWords: 2, oldWords: 0, oldWordsLeftOver: 0 });
});

test("no saved words today keeps the new ones", () => {
  assert.deepEqual(planLesson(limits, freshDay, { savedWords: 0 }), { newWords: 5, savedWords: 0, oldWords: 10, oldWordsLeftOver: 0 });
});

test("only review gives the places of new and saved words to old ones", () => {
  assert.deepEqual(planLesson(limits, freshDay, { newWords: 0 }), { newWords: 0, savedWords: 0, oldWords: 15, oldWordsLeftOver: 0 });
  assert.deepEqual(
    planLesson(limits, { ...freshDay, totalDone: 60, due: 40 }, { newWords: 0 }),
    { newWords: 0, savedWords: 0, oldWords: 15, oldWordsLeftOver: 20 },
  );
});

const order = (newWords: string[], savedWords: string[], oldWords: string[]) =>
  mixLesson(newWords, savedWords, oldWords).map((s) => `${s.activity}:${s.word}`).join(" ");

test("each new word is checked once, after other steps", () => {
  assert.equal(
    order(["N1", "N2"], [], ["a", "b", "c"]),
    "learn:N1 review:a review:b learn:N2 review:c check:N1 check:N2",
  );
  assert.equal(order(["N1", "N2", "N3"], [], []), "learn:N1 learn:N2 check:N1 learn:N3 check:N2 check:N3");
  assert.equal(order([], [], ["a", "b"]), "review:a review:b");
});

test("new and saved words take turns", () => {
  assert.equal(
    order(["N1", "N2"], ["S1"], ["a", "b", "c"]),
    "learn:N1 review:a learn:S1 review:b check:N1 learn:N2 review:c check:S1 check:N2",
  );
});
