import { test } from "node:test";
import assert from "node:assert/strict";

import { summarizeQuestion } from "./card-context";

const q = { questionText: "Pourquoi Paul est-il en retard ?", options: ["Le bus", "Le train", "La pluie", "Le réveil"], answer: 1 };

test("the summary hides the key until the learner answers", () => {
  const hidden = summarizeQuestion(q, false);
  assert.ok(!hidden.includes("Correct:"));
  assert.ok(hidden.includes("has not answered"));
  assert.ok(summarizeQuestion(q, true).includes("Correct: B"));
});
