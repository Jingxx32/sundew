import { test } from "node:test";
import assert from "node:assert/strict";

import { dictionaryCard } from "./dictionary-card";

test("dictionary card follows the spec template", () => {
  assert.deepEqual(dictionaryCard({ lemma: "décevoir", gloss: "to disappoint", inContext: "let down", sentence: "Le film m'a déçu." }), {
    point: "décevoir — to disappoint",
    front: "What does « décevoir » mean?\nLe film m'a déçu.",
    back: "to disappoint\nHere: let down",
    topic: "word_meaning",
  });
  assert.equal(dictionaryCard({ lemma: "avoir beau", gloss: "however much", inContext: null, sentence: null }).topic, "fixed_expression");
});

test("an empty gloss falls back to the lemma, never an empty back", () => {
  const card = dictionaryCard({ lemma: "décevoir", gloss: "  ", inContext: null, sentence: null });
  assert.equal(card.point, "décevoir — décevoir");
  assert.equal(card.back, "décevoir");
});
