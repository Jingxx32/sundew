import assert from "node:assert/strict";
import test from "node:test";
import { curateLeveledDecks, pickCardGlosses, spreadVerbs, stripTcfBoilerplate, type CurationEntry, type CurationForm, type CurationQuestion } from "./deck-curation";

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

const dictEntry = (id: string, pos: CurationEntry["pos"], etymology = 0): CurationEntry => ({
  id, lemma: id.split("/")[0], pos, etymology, gender: null,
  senses: [{ gloss: id, tags: [], examples: [], synonyms: [] }], aiExtras: null,
});
const reading = (...texts: string[]): CurationQuestion[] => texts.map((text, i) => ({ id: `q${i}`, skill: "reading", level: "A1", texts: [text] }));

test("curateLeveledDecks keeps words whose only entries have a numbered etymology, first one on a tie", () => {
  const entries = [dictEntry("livre/pound", "noun", 2), dictEntry("livre/book", "noun", 1), dictEntry("vie/life", "noun", 1)];
  const items = curateLeveledDecks(reading("La vie dans un livre."), entries, []);
  assert.deepEqual(items.map((i) => i.entryId).sort(), ["livre/book", "vie/life"]);
});

test("curateLeveledDecks reads a form shared by a noun or adjective and a verb from the words around it", () => {
  const entries = [
    dictEntry("monde", "noun"), dictEntry("monder", "verb"),
    dictEntry("jeune", "adj"), dictEntry("jeuner", "verb"),
    dictEntry("voyage", "noun"), dictEntry("voyager", "verb"),
    dictEntry("été", "noun", 1), dictEntry("être", "verb"), dictEntry("s'en être", "verb"), dictEntry("est", "noun", 1),
    dictEntry("fait", "adj"), dictEntry("faire", "verb"),
    dictEntry("bon", "adj"), dictEntry("bonne", "noun"),
    dictEntry("comment", "adv"), dictEntry("comment", "noun", 1), dictEntry("comme", "conj"), dictEntry("commer", "verb"),
    dictEntry("important", "adj"), dictEntry("importer", "verb"), dictEntry("privé", "adj"), dictEntry("priver", "verb"),
    dictEntry("volée", "noun"), dictEntry("voler", "verb"),
    dictEntry("partie", "noun"), dictEntry("parti", "adj"), dictEntry("partir", "verb"),
  ];
  const forms: CurationForm[] = [
    ["monde", "monder"], ["jeune", "jeuner"], ["jeunes", "jeune"], ["jeunes", "jeuner"], ["voyage", "voyager"], ["voyageons", "voyager"],
    ["est", "être"], ["fait", "faire"], ["bonne", "bon"], ["partent", "partir"], ["importent", "importer"], ["privée", "privé"], ["privent", "priver"], ["volées", "volée"], ["volent", "voler"], ["comme", "commer"], ["comment", "commer"],
  ].map(([form, entryId]) => ({ form, entryId, description: "present indicative" }));
  forms.push(
    { form: "fait", entryId: "faire", description: "past participle" },
    { form: "été", entryId: "être", description: "past participle" },
    { form: "été", entryId: "s'en être", description: "past participle" },
    { form: "important", entryId: "importer", description: "present participle gerund" },
    { form: "privé", entryId: "priver", description: "past participle" },
    { form: "volé", entryId: "voler", description: "past participle" },
    { form: "parti", entryId: "partir", description: "past participle" },
    { form: "partie", entryId: "parti", description: "feminine" },
  );
  const items = curateLeveledDecks(
    reading("Tout le monde est là.", "Les jeunes ont fait un voyage.", "Il voyage en été, nous voyageons aussi.", "Elle a été malade.", "Une bonne partie du texte.", "Ils partent, elle est partie.", "Comment ? Comme ça.", "Il est important. Ils importent.", "La vie privée. Ils privent.", "Ils volent.", "Elles ont été volées."),
    entries,
    forms,
  );
  assert.deepEqual(
    Object.fromEntries(items.map((i) => [i.entryId, i.totalCount])),
    { monde: 1, jeune: 1, voyage: 1, voyager: 1, "été": 1, faire: 1, bon: 1, partie: 1, partir: 1, comment: 1, important: 1, importer: 1, "privé": 1, priver: 1, "être": 5, voler: 2 },
  );
});

test("spreadVerbs mixes verbs in evenly and keeps each group's order", () => {
  const spread = (words: string) => spreadVerbs(words.split(" "), (w) => w.startsWith("v")).join(" ");
  assert.equal(spread("v1 v2 v3 n1 n2 n3 n4 n5 n6 n7 n8 n9 n10 n11 n12"), "n1 n2 v1 n3 n4 n5 n6 v2 n7 n8 n9 n10 v3 n11 n12");
  assert.equal(spread("v1 v2"), "v1 v2");
  assert.equal(spread("n1 n2"), "n1 n2");
});
