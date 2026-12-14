import assert from "node:assert/strict";
import test from "node:test";
import { pickRepeatedMistakes, type MistakeRow } from "./repeated-mistakes";

const row = (submissionId: string, subcategory: string, original: string, spanStart = 0): MistakeRow => ({
  submissionId,
  subcategory,
  original,
  correction: original + "!",
  spanStart,
});

test("a leaf in this essay and in 2 earlier essays is the 3rd essay", () => {
  const r = pickRepeatedMistakes({
    currentId: "c",
    earlierIds: ["e1", "e2"],
    rows: [row("c", "elision", "que il"), row("e1", "elision", "le arbre"), row("e2", "elision", "je ai")],
  });
  assert.deepEqual(
    r.map((m) => [m.subcategory, m.essayNumber, m.category]),
    [["elision", 3, "Orthography"]],
  );
  assert.deepEqual(r[0].thisTime, { original: "que il" });
  assert.deepEqual(r[0].lastTime, { original: "le arbre", correction: "le arbre!" });
});

test("only one earlier essay is not a repeat", () => {
  assert.deepEqual(
    pickRepeatedMistakes({
      currentId: "c",
      earlierIds: ["e1", "e2"],
      rows: [row("c", "elision", "que il"), row("e2", "elision", "le arbre")],
    }),
    [],
  );
});

test("several errors of one leaf in one essay count once", () => {
  assert.deepEqual(
    pickRepeatedMistakes({
      currentId: "c",
      earlierIds: ["e1"],
      rows: [row("c", "accent", "tres"), row("e1", "accent", "a", 0), row("e1", "accent", "ou", 5), row("e1", "accent", "deja", 9)],
    }),
    [],
  );
});

test("at most 2, highest count first, ties to the most recent", () => {
  const r = pickRepeatedMistakes({
    currentId: "c",
    earlierIds: ["e1", "e2", "e3", "e4"],
    rows: [
      row("c", "accent", "x"),
      row("c", "elision", "y"),
      row("c", "partitive", "z"),
      ...["e1", "e2", "e3", "e4"].map((e) => row(e, "accent", "a")),
      row("e3", "elision", "b"),
      row("e4", "elision", "b"),
      row("e1", "partitive", "d"),
      row("e2", "partitive", "d"),
    ],
  });
  assert.deepEqual(
    r.map((m) => [m.subcategory, m.essayNumber]),
    [
      ["accent", 5],
      ["partitive", 3],
    ],
  );
});

test("this time and last time are each essay's first error by position", () => {
  const r = pickRepeatedMistakes({
    currentId: "c",
    earlierIds: ["e1", "e2"],
    rows: [
      row("c", "elision", "second", 20),
      row("c", "elision", "first", 3),
      row("e1", "elision", "late", 40),
      row("e1", "elision", "early", 1),
      row("e2", "elision", "old", 0),
    ],
  });
  assert.equal(r[0].thisTime.original, "first");
  assert.equal(r[0].lastTime.original, "early");
});

test("essays beyond the 10 most recent do not count", () => {
  const earlierIds = Array.from({ length: 12 }, (_, i) => `e${i + 1}`);
  assert.deepEqual(
    pickRepeatedMistakes({
      currentId: "c",
      earlierIds,
      rows: [row("c", "elision", "que il"), row("e10", "elision", "a"), row("e11", "elision", "b"), row("e12", "elision", "c")],
    }),
    [],
  );
});

test("a retired key counts as its new leaf", () => {
  const r = pickRepeatedMistakes({
    currentId: "c",
    earlierIds: ["e1", "e2"],
    rows: [row("c", "elision", "que il"), row("e1", "liaison_elision", "le arbre"), row("e2", "elision", "je ai")],
  });
  assert.deepEqual(
    r.map((m) => [m.subcategory, m.essayNumber]),
    [["elision", 3]],
  );
});
