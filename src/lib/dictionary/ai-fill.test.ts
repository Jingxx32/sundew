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

const valid = {
  senseOrder: [1, 0],
  examples: [{ fr: "Nous avons dégusté un bon fromage.", en: "We tasted a good cheese." }],
  collocations: [{ fr: "déguster un vin", en: "to taste a wine" }],
  synonyms: ["savourer", "goûter"],
};

test("the prompt carries every Wiktionary sense and the grounding rules", () => {
  const [system, user] = buildFillMessages(deguster);
  assert.equal(system.role, "system");
  assert.match(system.content, /new sentences/);
  assert.match(system.content, /Do not invent meanings/);
  assert.match(user.content, /to try, to taste \(food or drink\)/);
  assert.match(user.content, /to savor, to relish something/);
});

test("parseFill accepts a well-formed answer", () => {
  assert.deepEqual(parseFill(JSON.stringify(valid), 2), valid);
});

test("parseFill rejects malformed answers", () => {
  assert.equal(parseFill("not json", 2), null);
  const tooMany = { ...valid, examples: Array(4).fill(valid.examples[0]) };
  assert.equal(parseFill(JSON.stringify(tooMany), 2), null);
  assert.equal(parseFill(JSON.stringify({ ...valid, examples: [] }), 2), null);
});

test("parseFill repairs a sense order that drops, repeats or invents indexes", () => {
  assert.deepEqual(parseFill(JSON.stringify({ ...valid, senseOrder: [1, 1] }), 2)?.senseOrder, [1, 0]);
  assert.deepEqual(parseFill(JSON.stringify({ ...valid, senseOrder: [] }), 2)?.senseOrder, [0, 1]);
  const thirty = parseFill(JSON.stringify({ ...valid, senseOrder: [5, 2, 99, 5, 0] }), 30)?.senseOrder;
  assert.equal(thirty?.length, 30);
  assert.deepEqual(thirty?.slice(0, 4), [5, 2, 0, 1]);
  assert.equal(new Set(thirty).size, 30);
});

test("pickPilot spreads the pilot across levels", () => {
  const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const rows = Array.from({ length: 60 }, (_, i) => ({ id: i, tcfFirstLevel: levels[i % 6], pos: i % 2 ? "verb" : "noun" }));
  const picked = pickPilot(rows, 12);
  assert.equal(picked.length, 12);
  for (const level of levels) assert.equal(picked.filter((r) => r.tcfFirstLevel === level).length, 2, level);
});
