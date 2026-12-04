import { test } from "node:test";
import assert from "node:assert/strict";

import { wordRecordTitle, wordRecordTopic } from "./word-record";

test("a word record's title is the lemma and its first gloss", () => {
  assert.equal(wordRecordTitle("décevoir", "to disappoint"), "décevoir — to disappoint");
  assert.equal(wordRecordTitle(" décevoir ", " to disappoint "), "décevoir — to disappoint");
});

test("an empty gloss leaves the lemma alone, and the title is capped at 160", () => {
  assert.equal(wordRecordTitle("décevoir", "  "), "décevoir");
  assert.equal(wordRecordTitle("x", "y".repeat(300)).length, 160);
});

test("an expression is a fixed expression, a single word a word meaning", () => {
  assert.equal(wordRecordTopic("avoir beau"), "fixed_expression");
  assert.equal(wordRecordTopic("décevoir"), "word_meaning");
});
