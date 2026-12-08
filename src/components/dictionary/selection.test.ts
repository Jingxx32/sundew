import assert from "node:assert/strict";
import test from "node:test";
import { autoMarkTarget, canOfferCreate, markChoices, parseDictSource, placeNear, saveSurface, selectionToWord, wordAt } from "./selection";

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

test("wordAt finds the word under a character, without its elided prefix", () => {
  const at = (s: string, i: number) => {
    const r = wordAt(s, i);
    return r && s.slice(r.start, r.end);
  };
  assert.equal(at("L’homme qu’il a vu", 3), "homme");
  assert.equal(at("L’homme qu’il a vu", 0), null);
  assert.equal(at("L’homme qu’il a vu", 11), "il");
  assert.equal(at("c'est vrai", 3), "est");
  assert.equal(at("aujourd’hui", 2), "aujourd’hui");
  assert.equal(at("peut-être", 1), "peut");
  assert.equal(at("peut-être", 6), "être");
  assert.equal(at("Il y a 25 %", 2), null);
  assert.equal(at("Il y a 25 %", 7), null);
  assert.equal(at("Il y a", 3), null);
  assert.equal(at("« Bonjour »", 4), "Bonjour");
});

test("markChoices puts Add to notebook first, then the gap marks the source allows", () => {
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "listening" }), ["save", "listening", "production"]);
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "reading" }), ["save", "production"]);
  assert.deepEqual(markChoices({ source: { type: "reading", documentId: "abc" }, skill: null }), ["save"]);
  assert.deepEqual(markChoices({ source: null, skill: null }), ["save"]);
});

test("a locked notebook drops Add to notebook beside the gap marks, but keeps a lone one for the members-only note", () => {
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "reading" }, { notebookLocked: true }), ["production"]);
  assert.deepEqual(markChoices({ source: null, skill: null }, { notebookLocked: true }), ["save"]);
});

test("a typed look-up saves the French lemma, a selection saves what was selected", () => {
  assert.equal(saveSurface("disappoint", "décevoir", null), "décevoir");
  assert.equal(saveSurface("déçu", "décevoir", { type: "tcf", tcfQuestionId: id }), "déçu");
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

test("toolbar Mark marks only a French form match, never a gloss hit", () => {
  const entry = { id: "e1" };
  assert.equal(autoMarkTarget({ entries: [entry], via: "form" }), entry);
  assert.equal(autoMarkTarget({ entries: [entry], via: "gloss" }), null);
  assert.equal(autoMarkTarget({ entries: [] as (typeof entry)[], via: "none" }), null);
});

test("Create entry is offered only for words from French text or with French letters", () => {
  assert.equal(canOfferCreate({ access: "full", via: "none", fromText: true, word: "pétanqueur" }), true);
  assert.equal(canOfferCreate({ access: "full", via: "none", fromText: false, word: "réseauter" }), true);
  assert.equal(canOfferCreate({ access: "full", via: "none", fromText: false, word: "asdf" }), false);
  assert.equal(canOfferCreate({ access: "guest", via: "none", fromText: true, word: "pétanqueur" }), false);
  assert.equal(canOfferCreate({ access: "full", via: "gloss", fromText: true, word: "x" }), false);
});
