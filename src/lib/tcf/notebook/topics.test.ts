import { test } from "node:test";
import assert from "node:assert/strict";

import { NOTE_TOPICS, isTopicForKind, topicsForKind } from "./topics";

test("every topic belongs to exactly one kind and ids are unique", () => {
  const all = [
    ...topicsForKind("vocabulary"),
    ...topicsForKind("grammar"),
    ...topicsForKind("hearing"),
    ...topicsForKind("comprehension"),
  ];
  assert.equal(all.length, 17);
  assert.deepEqual(all, Object.keys(NOTE_TOPICS));
});

test("isTopicForKind rejects another kind's topic and unknown ids", () => {
  assert.equal(isTopicForKind("tense_mood", "grammar"), true);
  assert.equal(isTopicForKind("tense_mood", "vocabulary"), false);
  assert.equal(isTopicForKind("vocab", "comprehension"), false);
  assert.equal(isTopicForKind(null, "grammar"), false);
});
