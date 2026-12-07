import assert from "node:assert/strict";
import test from "node:test";
import { audioCredit, groupAndRank, orderedSenses, type LookupRow } from "./rank";
import type { DictSense } from "./types";

const sense = (gloss: string, tags: string[] = []): DictSense => ({ gloss, tags, examples: [], synonyms: [] });

test("homographs are grouped per entry, deduplicated and ranked by count", () => {
  const rows: LookupRow[] = [
    { entryId: "est", lemma: "est", pos: "adj", senses: [sense("east")], tcfQuestionCount: 2036, description: "dictionary form" },
    { entryId: "etre", lemma: "être", pos: "verb", senses: [sense("to be")], tcfQuestionCount: 2500, description: "present indicative · 3rd person singular" },
    { entryId: "etre", lemma: "être", pos: "verb", senses: [sense("to be")], tcfQuestionCount: 2500, description: "third-person singular present indicative of être" },
    { entryId: "etre", lemma: "être", pos: "verb", senses: [sense("to be")], tcfQuestionCount: 2500, description: "present indicative · 3rd person singular" },
  ];
  assert.deepEqual(groupAndRank(rows), [
    { entryId: "etre", matchedAs: ["present indicative · 3rd person singular", "third-person singular present indicative of être"] },
    { entryId: "est", matchedAs: ["dictionary form"] },
  ]);
});

test("entries with only marked senses rank after plain ones", () => {
  const rows: LookupRow[] = [
    { entryId: "celer", lemma: "celer", pos: "verb", senses: [sense("to conceal", ["literary", "transitive"])], tcfQuestionCount: 133, description: "past historic" },
    { entryId: "cela", lemma: "cela", pos: "pron", senses: [sense("that")], tcfQuestionCount: 40, description: "dictionary form" },
  ];
  assert.deepEqual(groupAndRank(rows).map((r) => r.entryId), ["cela", "celer"]);
});

test("a headword outranks a verb matched only as its present participle; function words win ties", () => {
  const row = (entryId: string, pos: string, tcfQuestionCount: number, description: string): LookupRow =>
    ({ entryId, lemma: entryId, pos, senses: [sense(entryId)], tcfQuestionCount, description });
  const rows = [
    row("devoir", "verb", 484, "present participle gerund"),
    row("devoir", "verb", 484, "present participle of devoir"),
    row("devant-noun", "noun", 68, "dictionary form"),
    row("devant-prep", "prep", 68, "dictionary form"),
  ];
  assert.deepEqual(groupAndRank(rows).map((r) => r.entryId), ["devant-prep", "devant-noun", "devoir"]);
});

test("a headword outranks a verb or noun that only inflects to it, except a common verb", () => {
  const row = (entryId: string, pos: string, tcfQuestionCount: number, description: string): LookupRow =>
    ({ entryId, lemma: entryId, pos, senses: [sense(entryId)], tcfQuestionCount, description });
  assert.deepEqual(groupAndRank([row("boucher", "verb", 12, "present indicative · 3rd person singular"), row("bouche", "noun", 6, "dictionary form")]).map((r) => r.entryId), ["bouche", "boucher"]);
  assert.deepEqual(groupAndRank([row("mai", "noun", 852, "plural of mai"), row("mais", "conj", 823, "dictionary form")]).map((r) => r.entryId), ["mais", "mai"]);
  assert.deepEqual(groupAndRank([row("être", "verb", 2523, "present indicative · 3rd person singular"), row("est", "noun", 2232, "dictionary form")]).map((r) => r.entryId), ["être", "est"]);
});

test("a participle adjective yields to the headword; a plain adjective keeps its form", () => {
  const row = (entryId: string, pos: string, tcfQuestionCount: number, description: string, tags: string[] = []): LookupRow =>
    ({ entryId, lemma: entryId, pos, senses: [sense(entryId, tags)], tcfQuestionCount, description });
  const partie = [row("partir", "verb", 407, "feminine singular of parti"), row("parti", "adj", 120, "feminine"), row("partie", "noun", 83, "dictionary form")];
  assert.equal(groupAndRank(partie)[0].entryId, "partie");
  assert.equal(groupAndRank([row("bon", "adj", 1489, "feminine"), row("bonne", "noun", 1329, "dictionary form")])[0].entryId, "bon");
  // A marginal headword still leaves the verb and its participle behind a noun that inflects to the form.
  const donnees = [
    row("donner", "verb", 366, "feminine plural of donné"),
    row("donné", "adj", 97, "plural feminine"),
    row("donnée", "noun", 46, "plural"),
    row("données", "noun", 34, "dictionary form", ["rare"]),
  ];
  assert.equal(groupAndRank(donnees)[0].entryId, "donnée");
});

test("orderedSenses applies the AI order and ignores bad indexes", () => {
  const [a, b, c] = [sense("a"), sense("b"), sense("c")];
  const extras = { examples: [], collocations: [], synonyms: [] };
  assert.deepEqual(orderedSenses([a, b, c], { ...extras, senseOrder: [2, 0, 1] }), [c, a, b]);
  assert.deepEqual(orderedSenses([a, b, c], { ...extras, senseOrder: [5] }), [a, b, c]);
  assert.deepEqual(orderedSenses([a, b, c], null), [a, b, c]);
});

test("audioCredit names Lingua Libre speakers", () => {
  assert.equal(audioCredit("LL-Q150 (fra)-GrandCelinien-livre.wav"), "GrandCelinien");
  assert.equal(audioCredit("Fr-chien.ogg"), "Wikimedia Commons");
});

test("lookupKey trims punctuation and strips elision", async () => {
  const { lookupKey } = await import("./lookup-key");
  assert.equal(lookupKey("«livre»,"), "livre");
  assert.equal(lookupKey("L’homme."), "homme");
  assert.equal(lookupKey("aujourd'hui"), "aujourd'hui");
});
