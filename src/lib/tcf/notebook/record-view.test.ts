import { test } from "node:test";
import assert from "node:assert/strict";

import type { DictionaryEntryView } from "@/lib/dictionary/lookup";
import { wordRecordView } from "./record-view";

const sense = (gloss: string, examples: string[] = []) => ({ gloss, tags: [], synonyms: [], examples: examples.map((fr) => ({ fr, en: null })) });
const entry = (over: Partial<DictionaryEntryView> = {}): DictionaryEntryView => ({
  id: "e1",
  lemma: "décevoir",
  pos: "verb",
  gender: null,
  ipa: "/de.sə.vwaʁ/",
  audio: [],
  senses: [sense("to disappoint", ["Il m'a déçu."]), sense("to deceive", ["Tu me déçois."]), sense("to let down"), sense("to fail")],
  synonyms: [],
  derived: [],
  tcfFirstLevel: null,
  matchedAs: [],
  aiExtras: {
    senseOrder: [0, 1, 2, 3],
    examples: ["a", "b", "c", "d"].map((fr) => ({ fr, en: null })),
    collocations: ["p1", "p2", "p3", "p4", "p5"].map((fr) => ({ fr, en: null })),
    synonyms: [],
  },
  source: "wiktionary",
  isVerb: true,
  ...over,
});

test("a word record shows three senses, three AI examples and four phrases", () => {
  assert.deepEqual(wordRecordView(entry(), "Le film m'a déçu."), {
    lemma: "décevoir",
    ipa: "/de.sə.vwaʁ/",
    pos: "verb",
    senses: ["to disappoint", "to deceive", "to let down"],
    examples: ["a", "b", "c"],
    phrases: ["p1", "p2", "p3", "p4"],
    sentence: "Le film m'a déçu.",
  });
});

test("without AI extras the dictionary's own examples are used and there are no phrases", () => {
  const view = wordRecordView(entry({ aiExtras: null }), null);
  assert.deepEqual(view?.examples, ["Il m'a déçu.", "Tu me déçois."]);
  assert.deepEqual(view?.phrases, []);
});

test("a word with no dictionary entry has no word view", () => {
  assert.equal(wordRecordView(null, "Le film m'a déçu."), null);
});
