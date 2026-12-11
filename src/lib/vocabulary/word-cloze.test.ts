import assert from "node:assert/strict";
import test from "node:test";
import { blankAt, chooseVariant, findForm, gradeFill, hintFor, needsTranslation, spreadSharedSentences, validateClozeItem } from "./word-cloze";

test("findForm finds an inflected form, longest first", () => {
  const m = findForm("Elle cherche ses clés.", ["cherche", "cherch", "chercher"]);
  assert.deepEqual(m && { form: m.form, start: m.start, end: m.end }, { form: "cherche", start: 5, end: 12 });
});
test("findForm matches after an elided prefix and ignores word fragments", () => {
  assert.equal(findForm("L'ensemble du groupe chante.", ["ensemble"])?.form, "ensemble");
  assert.equal(findForm("L’ensemble du groupe chante.", ["ensemble"])?.form, "ensemble");
  assert.equal(findForm("Il est désolé.", ["sole"]), null);
});
test("findForm is case-insensitive and returns the text as written", () => {
  assert.equal(findForm("Déguster un vin.", ["déguster"])?.form, "Déguster");
});
test("findForm with only the lemma", () => assert.equal(findForm("Un roman court.", ["roman"])?.form, "roman"));
test("blankAt", () => assert.equal(blankAt("Je cherche la clé.", { start: 3, end: 10 }), "Je ____ la clé."));
test("chooseVariant", () => {
  assert.deepEqual(chooseVariant({ attempts: 0, hasMet: true, examples: 2, sameWord: true }), { kind: "met" });
  assert.deepEqual(chooseVariant({ attempts: 3, hasMet: true, examples: 2, sameWord: true }), { kind: "example", index: 0 });
  assert.deepEqual(chooseVariant({ attempts: 0, hasMet: false, examples: 2, sameWord: null }), { kind: "example", index: 0 });
  assert.deepEqual(chooseVariant({ attempts: 2, hasMet: true, examples: 0, sameWord: null }), { kind: "met" });
  assert.deepEqual(chooseVariant({ attempts: 4, hasMet: true, examples: 3, sameWord: false }), { kind: "met" });
  assert.deepEqual(chooseVariant({ attempts: 0, hasMet: false, examples: 0, sameWord: null }), { kind: "gloss" });
});
test("gradeFill", () => {
  assert.deepEqual(gradeFill("dégusté", "dégusté", []), { correct: true, accentOnly: false, otherForm: false });
  assert.deepEqual(gradeFill("degusté", "dégusté", []), { correct: true, accentOnly: true, otherForm: false });
  assert.deepEqual(gradeFill("Déguster.", "dégusté", ["déguster"]), { correct: true, accentOnly: false, otherForm: true });
  assert.equal(gradeFill("l'ensemble", "ensemble", []).correct, true);
  assert.equal(gradeFill("goûté", "dégusté", ["déguster"]).correct, false);
  assert.equal(gradeFill("  ", "dégusté", []).correct, false);
});
test("hintFor", () => {
  assert.equal(hintFor("dégusté"), "d _ _ _ _ _ _");
  assert.equal(hintFor("me l'"), "m _   _ '");
});
test("spreadSharedSentences keeps shared sentences apart", () => {
  const out = spreadSharedSentences(["a1", "a2", "b", "c"], (c) => c[0]);
  assert.equal(out.length, 4);
  for (let i = 1; i < out.length; i++) assert.ok(!(out[i][0] === "a" && out[i - 1][0] === "a"), out.join(","));
  assert.deepEqual(spreadSharedSentences(["x", "y"], () => null), ["x", "y"]);
});
test("spreadSharedSentences moves an unrelated card between a pair that comes last", () => {
  const out = spreadSharedSentences(["x", "a1", "a2"], (c) => (c === "x" ? null : "a"));
  assert.deepEqual(out, ["a1", "x", "a2"]);
});
test("gradeFill accepts an expected answer that itself starts with an elision", () => {
  assert.equal(gradeFill("s'est", "s'est", []).correct, true);
  assert.equal(gradeFill("s’est", "s'est", []).correct, true);
  assert.equal(gradeFill("d'accord", "d'accord", []).correct, true);
  assert.equal(gradeFill("l'", "l'", []).correct, true);
});
test("gradeFill ignores a pronoun or auxiliary typed before the blanked word", () => {
  assert.equal(gradeFill("s'est blessé", "blessé", []).correct, true);
  assert.equal(gradeFill("ai envie", "envie", []).correct, true);
});
test("gradeFill still requires the pronoun when the blank is the pronoun", () => {
  assert.equal(gradeFill("est", "s'est", []).correct, false);
});
test("needsTranslation retries a failed translation after a day", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(needsTranslation({ cached: false, triedAt: null }, now), true);
  assert.equal(needsTranslation({ cached: true, triedAt: now }, now), false);
  assert.equal(needsTranslation({ cached: false, triedAt: new Date("2026-12-10T01:00:00Z") }, now), false);
  assert.equal(needsTranslation({ cached: false, triedAt: new Date("2026-12-09T11:00:00Z") }, now), true);
});

const input = { id: "1", lemma: "chercher", gloss: "to look for", surface: "cherche", text: "Bonjour. Je cherche la poste, s'il vous plaît." };
const ok = { sentence: "Je cherche la poste, s'il vous plaît.", answer: "cherche", en: "I'm looking for the post office, please.", sameWord: true, gloss: "look for" };
test("a valid cloze item passes", () => assert.deepEqual(validateClozeItem(input, ok), ok));
test("an answer missing from the sentence fails", () => assert.equal(validateClozeItem(input, { ...ok, answer: "trouve" }), null));
test("a sentence not taken from the text fails", () => assert.equal(validateClozeItem(input, { ...ok, sentence: "Je cherche un taxi." }), null));
test("empty English fails", () => assert.equal(validateClozeItem(input, { ...ok, en: " " }), null));
test("the answer is returned as written in the sentence", () =>
  assert.equal(validateClozeItem(input, { ...ok, answer: "Cherche" })?.answer, "cherche"));
