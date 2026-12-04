import { test } from "node:test";
import assert from "node:assert/strict";

import { sentenceAround, wordRecordTitle, wordRecordTopic } from "./word-record";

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

test("a record keeps only the sentence the word was met in", () => {
  const text = "Le train part à huit heures. Mon Voisin arrive en retard ! Nous attendons sur le quai.";
  assert.equal(sentenceAround(text, "voisin"), "Mon Voisin arrive en retard !");
  assert.equal(sentenceAround("Bonjour.\nIl est déçu de son voyage.", "déçu"), "Il est déçu de son voyage.");
});

test("when the word is not found the whole text is kept", () => {
  assert.equal(sentenceAround("  Il pleut. Il fait froid.  ", "neige"), "Il pleut. Il fait froid.");
});
