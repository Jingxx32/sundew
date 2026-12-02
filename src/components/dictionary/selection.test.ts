import assert from "node:assert/strict";
import test from "node:test";
import { markChoices, parseDictSource, placeNear, selectionToWord } from "./selection";

const id = "3f2c1b9e-0d7a-4c1e-9a43-5b8f1a2e6c10";

test("parseDictSource reads the data attributes", () => {
  assert.deepEqual(parseDictSource(`tcf:${id}`, "listening"), { source: { type: "tcf", tcfQuestionId: id }, skill: "listening" });
  assert.deepEqual(parseDictSource("reading:abc", null), { source: { type: "reading", documentId: "abc" }, skill: null });
  assert.deepEqual(parseDictSource("none", null), { source: null, skill: null });
  assert.deepEqual(parseDictSource(null, "reading"), { source: null, skill: "reading" });
});

test("selectionToWord keeps words and short expressions only", () => {
  assert.equal(selectionToWord("  dégustait "), "dégustait");
  assert.equal(selectionToWord("tout à fait"), "tout à fait");
  assert.equal(selectionToWord("Il a dégusté un plat local hier"), null);
  assert.equal(selectionToWord("12"), null);
  assert.equal(selectionToWord("a"), null);
  assert.equal(selectionToWord("x".repeat(41)), null);
});

test("markChoices depends on where the text came from", () => {
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "listening" }), ["listening", "recognition", "production"]);
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "reading" }), ["recognition", "production"]);
  assert.deepEqual(markChoices({ source: { type: "reading", documentId: "abc" }, skill: null }), ["save"]);
  assert.deepEqual(markChoices({ source: null, skill: null }), []);
});

test("placeNear keeps a floating box inside the viewport", () => {
  const viewport = { w: 1280, h: 800 };
  assert.deepEqual(placeNear({ left: 100, top: 100, bottom: 120, width: 60 }, { w: 360, h: 300 }, viewport), { x: 16, y: 128 });
  assert.deepEqual(placeNear({ left: 1200, top: 700, bottom: 720, width: 40 }, { w: 360, h: 300 }, viewport), { x: 904, y: 392 });
});

test("punctuation caught by a drag is trimmed", () => {
  assert.equal(selectionToWord("dégustait."), "dégustait");
  assert.equal(selectionToWord("«livre»"), "livre");
  assert.equal(selectionToWord("(livre),"), "livre");
  assert.equal(selectionToWord("aujourd'hui"), "aujourd'hui");
});
