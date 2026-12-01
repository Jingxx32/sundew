// Fixture records are real entries from kaikki.org / Wiktionary (CC BY-SA 4.0),
// trimmed of etymology, category and link fields.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { describeFormTags, mergeDuplicateEntries, parseWiktionaryRecord } from "./wiktionary";

const records = readFileSync(new URL("./fixtures/wiktionary-sample.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as Record<string, unknown>);
const [livreBook, livrePound, livreVerbForm, chien, abhorrer, fanny] = records;
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

test("a noun becomes an entry with gender, IPA, audio and its forms", () => {
  const parsed = parseWiktionaryRecord(livreBook);
  assert.ok(parsed?.entry);
  const { entry, forms } = parsed;
  assert.equal(entry.lemma, "livre");
  assert.equal(entry.pos, "noun");
  assert.equal(entry.gender, "m");
  assert.equal(entry.ipa, "/livʁ/");
  assert.ok(entry.audio.length > 0 && entry.audio.length <= 3);
  assert.match(entry.audio[0].url, /\.mp3$/);
  assert.deepEqual(entry.senses.map((s) => s.gloss), ["book"]);
  assert.ok(entry.synonyms.includes("bouquin"));
  assert.deepEqual(forms, [
    { form: "livre", lemma: "livre", pos: "noun", description: "dictionary form" },
    { form: "livres", lemma: "livre", pos: "noun", description: "plural" },
  ]);
});

test("homographs stay separate entries", () => {
  const book = parseWiktionaryRecord(livreBook)!.entry!;
  const pound = parseWiktionaryRecord(livrePound)!.entry!;
  assert.equal(pound.gender, "f");
  assert.notEqual(book.etymology, pound.etymology);
  assert.equal(pound.senses[0].gloss, "metrical pound, half a kilogramme, 500 g");
});

test("a form-of record yields only forms pointing at its lemma", () => {
  const parsed = parseWiktionaryRecord(livreVerbForm);
  assert.ok(parsed);
  assert.equal(parsed.entry, null);
  assert.deepEqual(parsed.forms, [
    { form: "livre", lemma: "livrer", pos: "verb", description: "first/third-person singular present indicative/subjunctive" },
    { form: "livre", lemma: "livrer", pos: "verb", description: "second-person singular imperative" },
  ]);
});

test("verb conjugation forms are kept and metadata rows dropped", () => {
  const { entry, forms } = parseWiktionaryRecord(abhorrer)!;
  assert.equal(entry?.gender, null);
  const surfaces = forms.map((f) => f.form);
  assert.ok(surfaces.includes("abhorrais"));
  for (const junk of ["no-table-tags", "fr-conj-auto"]) assert.ok(!surfaces.includes(junk), junk);
  assert.ok(!surfaces.some((s) => s.includes("+ past participle")));
});

test("proper names are skipped", () => {
  assert.equal(parseWiktionaryRecord(fanny), null);
});

test("records in other languages are skipped", () => {
  const english = clone(chien);
  english.lang_code = "en";
  assert.equal(parseWiktionaryRecord(english), null);
});

test("obsolete and archaic senses are dropped", () => {
  const record = clone(chien) as { senses: { tags?: string[] }[] };
  record.senses[1].tags = ["masculine", "obsolete"];
  record.senses.push({ ...clone(record.senses[0]), tags: ["archaic"] });
  const { entry } = parseWiktionaryRecord(record)!;
  assert.deepEqual(entry?.senses.map((s) => s.gloss), ["dog"]);
});

test("quotations and examples on vulgar or slang senses are dropped", () => {
  const record = clone(chien) as { senses: { tags?: string[]; examples?: unknown[] }[] };
  record.senses[0].examples = [
    { text: "Le chien aboie.", english: "The dog barks.", type: "example" },
    { text: "Une longue citation.", english: "A long quote.", type: "quotation", ref: "Zola" },
  ];
  record.senses[1].tags = ["vulgar"];
  record.senses[1].examples = [{ text: "Rude.", english: "Rude.", type: "example" }];
  const { entry } = parseWiktionaryRecord(record)!;
  assert.deepEqual(entry?.senses[0].examples, [{ fr: "Le chien aboie.", en: "The dog barks." }]);
  assert.deepEqual(entry?.senses[1].examples, []);
  assert.equal(entry?.senses.length, 2);
});

test("typographic apostrophes are normalised in forms", () => {
  const record = clone(chien) as { word: string };
  record.word = "aujourd’hui";
  const { entry, forms } = parseWiktionaryRecord(record)!;
  assert.equal(entry?.lemma, "aujourd'hui");
  assert.equal(forms[0].form, "aujourd'hui");
});

test("describeFormTags reads like a grammar label", () => {
  assert.equal(describeFormTags(["first-person", "imperfect", "indicative", "singular"]), "imperfect indicative · 1st person singular");
  assert.equal(describeFormTags(["plural"]), "plural");
  assert.equal(describeFormTags(["participle", "past"]), "past participle");
});

test("a record whose only sense is an alternative form still becomes an entry", () => {
  const record = clone(chien) as { word: string; pos: string; senses: unknown[] };
  record.word = "aux";
  record.pos = "contraction";
  record.senses = [{ glosses: ["Contraction of à + les"], alt_of: [{ word: "à" }], tags: ["abbreviation", "alt-of", "contraction"] }];
  assert.deepEqual(parseWiktionaryRecord(record)?.entry?.senses.map((s) => s.gloss), ["Contraction of à + les"]);
});

test("an archaic sense is kept when it is the only one", () => {
  const record = clone(chien) as { senses: { tags?: string[] }[] };
  record.senses = [{ ...record.senses[0], tags: ["archaic"] }];
  assert.deepEqual(parseWiktionaryRecord(record)?.entry?.senses.map((s) => s.gloss), ["dog"]);
});

test("homographs differing only in case merge into one entry", () => {
  const lower = clone(chien) as { word: string; senses: { glosses: string[] }[] };
  lower.word = "français";
  lower.senses = [{ glosses: ["French (language)"] }];
  const upper = clone(lower);
  upper.word = "Français";
  upper.senses = [{ glosses: ["Frenchman"] }];
  const merged = mergeDuplicateEntries([parseWiktionaryRecord(upper)!.entry!, parseWiktionaryRecord(lower)!.entry!]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].senses.map((s) => s.gloss), ["French (language)", "Frenchman"]);
});

test("headwords without a single letter (Braille, symbols) are skipped", () => {
  const record = clone(chien) as { word: string; pos: string };
  record.word = "⠐";
  record.pos = "contraction";
  assert.equal(parseWiktionaryRecord(record), null);
});

test("abbreviations and spelling variants are dropped; contractions are kept", () => {
  const record = clone(chien) as { word: string; senses: unknown[] };
  record.word = "de";
  record.senses = [{ glosses: ["abbreviation of dame"], alt_of: [{ word: "dame" }], tags: ["abbreviation", "alt-of"] }];
  assert.equal(parseWiktionaryRecord(record), null);
});
