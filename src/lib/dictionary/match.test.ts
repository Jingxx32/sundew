import assert from "node:assert/strict";
import test from "node:test";
import { getTableColumns } from "drizzle-orm";
import { dictionaryEntries } from "@/lib/db/schema";
import { entryKey, importConflictSet, IMPORT_UPDATE_COLUMNS, matchBank, resolveRoots } from "./match";
import type { EntryDraft, FormDraft } from "./wiktionary";

const entry = (lemma: string, pos: EntryDraft["pos"], etymology: number): EntryDraft => ({
  lemma, pos, etymology, gender: null, ipa: null, audio: [], senses: [{ gloss: lemma, tags: [], examples: [], synonyms: [] }], synonyms: [], derived: [], fromCapitalized: false,
});
const entries = [entry("livre", "noun", 1), entry("livre", "noun", 2), entry("livrer", "verb", 0), entry("peut-être", "adv", 0), entry("chat", "noun", 0)];
const forms: FormDraft[] = [
  { form: "livres", lemma: "livre", pos: "noun", description: "plural" },
  { form: "livre", lemma: "livrer", pos: "verb", description: "first/third-person singular present indicative/subjunctive" },
];

test("a form shared by several lemmas counts for every matching entry", () => {
  const { stats } = matchBank(
    [
      { level: "B1", texts: ["Il a des livres."] },
      { level: "A2", texts: ["Je livre un livre."] },
    ],
    entries,
    forms,
  );
  assert.deepEqual(stats.get(entryKey(entries[0])), { firstLevel: "A2", questionCount: 2 });
  assert.deepEqual(stats.get(entryKey(entries[1])), { firstLevel: "A2", questionCount: 2 });
  assert.deepEqual(stats.get(entryKey(entries[2])), { firstLevel: "A2", questionCount: 1 });
});

test("a question counts once per entry however often the word appears", () => {
  const { stats } = matchBank([{ level: "B2", texts: ["chat chat", "chat"] }], entries, forms);
  assert.deepEqual(stats.get(entryKey(entries[4])), { firstLevel: "B2", questionCount: 1 });
});

test("unmatched words are collected with their question counts", () => {
  const { unknown } = matchBank([{ level: "A1", texts: ["zzkq chat"] }, { level: "A1", texts: ["zzkq"] }], entries, forms);
  assert.equal(unknown.get("zzkq"), 2);
  assert.equal(unknown.has("chat"), false);
});

test("hyphenated words match whole, else by their parts", () => {
  const { stats, unknown } = matchBank([{ level: "C1", texts: ["peut-être chat-livre"] }], entries, forms);
  assert.equal(stats.get(entryKey(entries[3]))?.questionCount, 1);
  assert.equal(stats.get(entryKey(entries[4]))?.questionCount, 1);
  assert.equal(unknown.size, 0);
});

test("re-importing never overwrites AI extras or provenance", () => {
  for (const column of ["ai_extras", "ai_model", "ai_filled_at", "source", "created_at"]) {
    assert.ok(!IMPORT_UPDATE_COLUMNS.includes(column), column);
  }
  assert.ok(IMPORT_UPDATE_COLUMNS.includes("senses"));
});

test("the euphonic t in inversions does not block a match", () => {
  const avoir = entry("avoir", "verb", 0);
  const elle = entry("elle", "pron", 0);
  const { stats, unknown } = matchBank([{ level: "A2", texts: ["A-t-elle fini ?"] }], [avoir, elle], [{ form: "a", lemma: "avoir", pos: "verb", description: "3rd" }]);
  assert.equal(stats.get(entryKey(avoir))?.questionCount, 1);
  assert.equal(stats.get(entryKey(elle))?.questionCount, 1);
  assert.equal(unknown.has("a-t-elle"), false);
});

test("chained form-of links resolve to the root lemma", () => {
  const edges = new Map([
    ["devenue|verb", ["devenu"]],
    ["devenu|verb", ["devenir"]],
    ["meilleures|adj", ["meilleur"]],
    ["meilleur|adj", ["bon"]],
    ["boucle|noun", ["boucle"]],
  ]);
  const entryLemmas = new Set(["devenir|verb", "bon|adj"]);
  assert.deepEqual(resolveRoots("devenue|verb", edges, entryLemmas), ["devenir|verb"]);
  assert.deepEqual(resolveRoots("meilleures|adj", edges, entryLemmas), ["bon|adj"]);
  assert.deepEqual(resolveRoots("devenir|verb", edges, entryLemmas), ["devenir|verb"]);
  assert.deepEqual(resolveRoots("boucle|noun", edges, entryLemmas), []);
});

test("the import's conflict set refreshes Wiktionary fields and flags changed senses for a re-fill", () => {
  const set = importConflictSet();
  for (const key of Object.keys(set)) assert.ok(key in getTableColumns(dictionaryEntries), key);
  assert.ok("senses" in set);
  assert.ok("aiFilledAt" in set);
  for (const key of ["aiExtras", "aiModel", "source", "createdAt"]) assert.ok(!(key in set), key);
});

test("surface stats count questions per exact word form", () => {
  const { surfaces } = matchBank(
    [
      { level: "B1", texts: ["des livres"] },
      { level: "A2", texts: ["Je livre un livre. zzkq"] },
    ],
    entries,
    forms,
  );
  assert.deepEqual(surfaces.get("livre"), { firstLevel: "A2", questionCount: 1 });
  assert.deepEqual(surfaces.get("livres"), { firstLevel: "B1", questionCount: 1 });
  assert.equal(surfaces.has("zzkq"), false);
});
