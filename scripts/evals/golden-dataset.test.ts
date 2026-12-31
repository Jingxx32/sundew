import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { SUBCATEGORY_RULES } from "../../src/lib/taxonomy";
import type { GoldenEvalCase } from "./build-golden";

const cases = readFileSync(path.join(__dirname, "datasets", "golden_v1.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as GoldenEvalCase);
const testSplit = cases.filter((c) => c.split === "test");

/** Whole-word occurrences, so "on" is not counted inside "raison". */
const countWord = (word: string, text: string) =>
  text.split(new RegExp(`(?<!\\p{L})${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "u")).length - 1;

test("has 30 dev cases and 20 test cases with unique ids and sentences", () => {
  assert.equal(cases.filter((c) => c.split === "dev").length, 30);
  assert.equal(testSplit.length, 20);
  assert.equal(new Set(cases.map((c) => c.id)).size, 50);
  assert.equal(new Set(cases.map((c) => c.cleanFr)).size, 50);
});

test("test split has 5 clean cases, to count false errors", () => {
  assert.equal(testSplit.filter((c) => c.expectedErrors.length === 0).length, 5);
});

test("test split has 2 cases whose wrong word also appears elsewhere, correctly", () => {
  const repeated = testSplit.filter((c) => c.expectedErrors.some((e) => countWord(e.original, c.contentFr) > 1));
  assert.equal(repeated.length, 2);
});

test("putting every correction back at its offsets gives the clean sentence", () => {
  for (const c of cases) {
    const fixed = c.expectedErrors.reduceRight(
      (text, e) => text.slice(0, e.start) + e.correction + text.slice(e.end),
      c.contentFr,
    );
    assert.equal(fixed, c.cleanFr, c.id);
  }
});

test("no error repeats the example its leaf shows the model in the prompt", () => {
  for (const c of cases) {
    for (const e of c.expectedErrors) {
      const example = SUBCATEGORY_RULES[e.subcategory].split("Example: ").at(-1) ?? "";
      assert.equal(countWord(e.original.toLowerCase(), example.toLowerCase()), 0, `${c.id}: "${e.original}"`);
    }
  }
});
