import assert from "node:assert/strict";
import test from "node:test";
import { curateLeveledDecks, pickCardGlosses, stripTcfBoilerplate, type CurationEntry, type CurationForm, type CurationQuestion } from "./deck-curation";
import { nextGoodLabel, scheduleDeckRating } from "./deck-card";

test("stripTcfBoilerplate removes standard TCF instructions", () => {
  const cleaned = stripTcfBoilerplate(
    "Écoutez le document sonore et la question. Choisissez la bonne réponse. Où va Marie ?",
  );
  assert.ok(!cleaned.toLowerCase().includes("sonore"));
  assert.ok(!cleaned.toLowerCase().includes("choisissez"));
  assert.ok(cleaned.includes("Où va Marie ?"));
});

test("curateLeveledDecks blocks closed-class homographs and splits listening/reading counts", () => {
  const entries: CurationEntry[] = [
    { id: "e-etre", lemma: "être", pos: "verb", etymology: 0, gender: null, senses: [{ gloss: "to be", tags: [], examples: [], synonyms: [] }], aiExtras: null },
    { id: "e-est-noun", lemma: "est", pos: "noun", etymology: 0, gender: "m", senses: [{ gloss: "east", tags: [], examples: [], synonyms: [] }], aiExtras: null },
    { id: "e-nous-noun", lemma: "nous", pos: "noun", etymology: 0, gender: "m", senses: [{ gloss: "divine reason", tags: ["philosophy"], examples: [], synonyms: [] }], aiExtras: null },
    { id: "e-gare", lemma: "gare", pos: "noun", etymology: 0, gender: "f", senses: [{ gloss: "train station", tags: [], examples: [], synonyms: [] }], aiExtras: null },
    { id: "e-voyager", lemma: "voyager", pos: "verb", etymology: 0, gender: null, senses: [{ gloss: "to travel", tags: [], examples: [], synonyms: [] }], aiExtras: null },
  ];
  const forms: CurationForm[] = [
    { form: "est", entryId: "e-etre", description: "3sg pres" },
    { form: "voyageons", entryId: "e-voyager", description: "1pl pres" },
  ];
  const questions: CurationQuestion[] = [
    { id: "q1", skill: "listening", level: "A1", texts: ["Nous allons à la gare. Le train est là."] },
    { id: "q2", skill: "reading", level: "A1", texts: ["La gare est ouverte."] },
    { id: "q3", skill: "reading", level: "A2", texts: ["Nous voyageons en train."] },
  ];

  const items = curateLeveledDecks(questions, entries, forms);
  const byLemma = new Map(items.map((i) => [i.lemma, i]));

  assert.equal(byLemma.has("est"), false, "closed-class 'est' must not credit noun 'east'");
  assert.equal(byLemma.has("nous"), false, "closed-class 'nous' must not credit noun 'divine reason'");
  assert.equal(byLemma.get("être")?.level, "A1");
  assert.equal(byLemma.get("gare")?.listeningCount, 1);
  assert.equal(byLemma.get("gare")?.readingCount, 1);
  assert.equal(byLemma.get("voyager")?.level, "A2");
});

test("pickCardGlosses skips archaic/historical senses when clean senses exist", () => {
  const { primary, secondary } = pickCardGlosses(
    [
      { gloss: "interrogation by torture", tags: ["historical"], examples: [], synonyms: [] },
      { gloss: "question, query", tags: [], examples: [], synonyms: [] },
      { gloss: "matter, issue", tags: [], examples: [], synonyms: [] },
    ],
    null,
  );
  assert.equal(primary, "question, query");
  assert.deepEqual(secondary, ["matter, issue"]);
});

test("scheduleDeckRating handles again, hard, good, and known", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const known = scheduleDeckRating(1, "known", now);
  assert.equal(known.status, "known");
  assert.equal(known.dueAt, null);

  const good1 = scheduleDeckRating(1, "good", now);
  assert.equal(good1.box, 2);
  assert.equal(good1.status, "learning");
  assert.ok(good1.dueAt);

  const good5 = scheduleDeckRating(5, "good", now);
  assert.equal(good5.status, "mastered");
  assert.equal(good5.dueAt, null);

  assert.equal(nextGoodLabel(1), "2d");
  assert.equal(nextGoodLabel(5), "Mastered");
});
