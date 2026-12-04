import assert from "node:assert/strict";
import test from "node:test";
import { conjugationTable, findForm } from "./conjugation";

const tense = (table: NonNullable<ReturnType<typeof conjugationTable>>, mood: string, key: string) =>
  table.moods.find((m) => m.mood === mood)!.tenses.find((t) => t.key === key)!;

test("déguster: imperfect 3rd singular, avoir, past participle", () => {
  const t = conjugationTable("déguster")!;
  assert.equal(t.auxiliary, "avoir");
  assert.equal(t.pastParticiple, "dégusté");
  assert.equal(tense(t, "indicatif", "imparfait").cells[2].form, "dégustait");
  assert.equal(tense(t, "indicatif", "imparfait").common, true);
  assert.equal(tense(t, "indicatif", "passé simple").common, false);
});

test("être: présent nous sommes; aller takes être", () => {
  assert.equal(tense(conjugationTable("être")!, "indicatif", "présent").cells[3].form, "sommes");
  assert.equal(conjugationTable("aller")!.auxiliary, "être");
});

test("the imperative has tu, nous and vous only", () => {
  const cells = tense(conjugationTable("parler")!, "impératif", "présent").cells;
  assert.deepEqual(cells.map((c) => c.person), [1, 3, 4]);
  assert.equal(cells[0].form, "parle");
});

test("unknown verbs have no table", () => {
  assert.equal(conjugationTable("zzkqer"), null);
});

test("findForm locates a looked-up form", () => {
  assert.deepEqual(findForm(conjugationTable("déguster")!, "dégustait"), [{ mood: "indicatif", tense: "imparfait", person: 2 }]);
});

test("a verb with no imperative still has a table, without the imperative", () => {
  const t = conjugationTable("pouvoir")!;
  assert.deepEqual(tense(t, "indicatif", "présent").cells.slice(0, 2).map((c) => c.form), ["peux", "peux"]);
  assert.equal(t.moods.some((m) => m.mood === "impératif"), false);
});

test("an impersonal verb keeps only its il forms", () => {
  const t = conjugationTable("falloir")!;
  assert.deepEqual(tense(t, "indicatif", "présent").cells.map((c) => [c.person, c.form]), [[2, "faut"]]);
  assert.equal(t.pastParticiple, "fallu");
});
