import assert from "node:assert/strict";
import test from "node:test";
import { buildFillMessages, parseFill, pickPilot } from "./ai-fill";

const deguster = {
  lemma: "déguster",
  pos: "verb",
  gender: null,
  senses: [
    { gloss: "to try, to taste (food or drink)", tags: [], examples: [], synonyms: [] },
    { gloss: "to savor, to relish something", tags: [], examples: [], synonyms: [] },
  ],
};

const answer = {
  mainSense: 1,
  examples: [{ fr: "Nous avons dégusté un bon fromage.", en: "We tasted a good cheese." }],
  collocations: [{ fr: "déguster un vin", en: "to taste a wine" }],
  synonyms: ["savourer", "goûter"],
};
const valid = { senseOrder: [1, 0], examples: answer.examples, collocations: answer.collocations, synonyms: answer.synonyms };

test("the prompt carries every Wiktionary sense and the grounding rules", () => {
  const [system, user] = buildFillMessages(deguster);
  assert.equal(system.role, "system");
  assert.match(system.content, /new sentences/);
  assert.match(system.content, /mainSense/);
  assert.doesNotMatch(system.content, /senseOrder/);
  assert.match(system.content, /Do not invent meanings/);
  assert.match(user.content, /to try, to taste \(food or drink\)/);
  assert.match(user.content, /to savor, to relish something/);
});

test("parseFill accepts a well-formed answer", () => {
  assert.deepEqual(parseFill(JSON.stringify(answer), 2), valid);
});

test("parseFill rejects malformed answers", () => {
  assert.equal(parseFill("not json", 2), null);
  const tooMany = { ...answer, examples: Array(4).fill(answer.examples[0]) };
  assert.equal(parseFill(JSON.stringify(tooMany), 2), null);
  assert.equal(parseFill(JSON.stringify({ ...answer, examples: [] }), 2), null);
});

test("the main sense goes first and the rest keep their order", () => {
  assert.deepEqual(parseFill(JSON.stringify({ ...answer, mainSense: 2 }), 4)?.senseOrder, [2, 0, 1, 3]);
  assert.deepEqual(parseFill(JSON.stringify({ ...answer, mainSense: 99 }), 3)?.senseOrder, [0, 1, 2]);
  assert.deepEqual(parseFill(JSON.stringify({ ...answer, mainSense: 0 }), 1)?.senseOrder, [0]);
});

test("pickPilot spreads the pilot across levels", () => {
  const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const rows = Array.from({ length: 60 }, (_, i) => ({ id: i, tcfFirstLevel: levels[i % 6], pos: i % 2 ? "verb" : "noun" }));
  const picked = pickPilot(rows, 12);
  assert.equal(picked.length, 12);
  for (const level of levels) assert.equal(picked.filter((r) => r.tcfFirstLevel === level).length, 2, level);
});
