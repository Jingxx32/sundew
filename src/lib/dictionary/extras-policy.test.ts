import assert from "node:assert/strict";
import test from "node:test";
import { extrasPolicy } from "./extras-policy";

const extras = { senseOrder: [0], examples: [{ fr: "x", en: "y" }], collocations: [], synonyms: [] };

test("guests generate missing extras and see existing ones when AI is enabled", () => {
  assert.equal(extrasPolicy("guest", { aiExtras: null, source: "wiktionary" }), "generate");
  assert.equal(extrasPolicy("guest", { aiExtras: extras, source: "wiktionary" }), "show");
});

test("members generate missing extras once and then see them", () => {
  assert.equal(extrasPolicy("full", { aiExtras: null, source: "wiktionary" }), "generate");
  assert.equal(extrasPolicy("admin", { aiExtras: extras, source: "wiktionary" }), "show");
});
