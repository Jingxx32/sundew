import assert from "node:assert/strict";
import test from "node:test";
import { entryToLookupResult } from "./mark";

const ai = { senseOrder: [0], examples: [{ fr: "Le chien aboie.", en: "The dog barks." }, { fr: "Mon chien dort.", en: null }, { fr: "Un troisième.", en: null }], collocations: [], synonyms: [] };

test("a noun with AI extras uses its first sense and AI examples", () => {
  const r = entryToLookupResult({
    lemma: "chien", pos: "noun", gender: "m", tcfFirstLevel: "A1", aiExtras: ai,
    senses: [{ gloss: "dog", tags: [], examples: [], synonyms: [] }],
  });
  assert.equal(r.lemma, "chien");
  assert.equal(r.pos, "noun · masc.");
  assert.equal(r.translation, "dog");
  assert.equal(r.lemma_translation, "dog");
  assert.equal(r.level, "A1");
  assert.equal(r.in_context, "");
  assert.deepEqual(r.examples, ["Le chien aboie.", "Mon chien dort."]);
});

test("without AI extras, Wiktionary examples are used; unknown levels fall back to B1", () => {
  const r = entryToLookupResult({
    lemma: "rentrer", pos: "verb", gender: null, tcfFirstLevel: null, aiExtras: null,
    senses: [{ gloss: "to go back", tags: [], examples: [{ fr: "rentrer dans la salle", en: "go back into the room" }], synonyms: [] }],
  });
  assert.equal(r.pos, "verb");
  assert.equal(r.level, "B1");
  assert.deepEqual(r.examples, ["rentrer dans la salle"]);
  assert.equal(entryToLookupResult({ lemma: "x", pos: "adj", gender: "f", tcfFirstLevel: "C2", aiExtras: null, senses: [{ gloss: "x", tags: [], examples: [], synonyms: [] }] }).level, "C2");
});

test("a view whose senses are already in AI order is stored with its first shown sense", () => {
  const r = entryToLookupResult({
    lemma: "x", pos: "noun", gender: "m", tcfFirstLevel: "B1",
    aiExtras: { ...ai, senseOrder: [1, 0] },
    // As lookup views deliver them: already reordered, main sense first.
    senses: [{ gloss: "main sense", tags: [], examples: [], synonyms: [] }, { gloss: "archaic sense", tags: ["archaic"], examples: [], synonyms: [] }],
  });
  assert.equal(r.translation, "main sense");
});
