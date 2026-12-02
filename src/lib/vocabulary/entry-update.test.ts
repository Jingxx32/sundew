import assert from "node:assert/strict";
import test from "node:test";
import { entryConflictUpdate } from "./entry-update";

const base = { lemma: "pour", pos: "preposition", level: "A1" as const, translation: "for", lemma_translation: "for", examples: ["Pour toi."] };

test("a look-up with an explanation refreshes the explanation and its sentence", () => {
  const set = entryConflictUpdate({ ...base, in_context: "Here 'pour' marks purpose." }, "Un cadeau pour toi.");
  assert.equal(set.inContext, "Here 'pour' marks purpose.");
  assert.equal(set.sentenceContext, "Un cadeau pour toi.");
  assert.equal(set.translation, "for");
});

test("a dictionary Mark (no explanation) keeps the stored explanation and its sentence", () => {
  const set = entryConflictUpdate({ ...base, in_context: "" }, "Une autre phrase.");
  assert.equal("inContext" in set, false);
  assert.equal("sentenceContext" in set, false);
  assert.equal(set.translation, "for");
});
