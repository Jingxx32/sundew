import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_SUBCATEGORIES,
  CLASSIFICATION_RULES,
  ERROR_TAXONOMY,
  RETIRED_SUBCATEGORIES,
  categoryOfSubcategory,
  SUBCATEGORY_RULES,
  type ErrorSubcategory,
} from "./taxonomy";

test("38 leaves in the 9 unchanged categories, keys unique", () => {
  assert.deepEqual(Object.keys(ERROR_TAXONOMY), [
    "Grammar",
    "GenderAgreement",
    "Articles",
    "Prepositions",
    "Pronouns",
    "NegationQuestion",
    "Vocabulary",
    "Orthography",
    "Syntax",
  ]);
  assert.equal(ALL_SUBCATEGORIES.length, 38);
  assert.equal(new Set(ALL_SUBCATEGORIES.map((s) => s.subcategory)).size, 38);
});

test("every leaf has a rule and there are 7 classification rules", () => {
  for (const { subcategory } of ALL_SUBCATEGORIES) {
    assert.ok(SUBCATEGORY_RULES[subcategory as ErrorSubcategory].length > 20, subcategory);
  }
  assert.equal(CLASSIFICATION_RULES.length, 7);
});

test("every retired key maps to a live leaf in the stated category", () => {
  assert.equal(Object.keys(RETIRED_SUBCATEGORIES).length, 8);
  for (const [old, to] of Object.entries(RETIRED_SUBCATEGORIES)) {
    assert.ok(!ALL_SUBCATEGORIES.some((s) => s.subcategory === old), `${old} is still a leaf`);
    assert.ok(to.subcategory in ERROR_TAXONOMY[to.category].subcategories, old);
  }
});

test("a leaf's category comes from the taxonomy, not from the model", () => {
  assert.equal(categoryOfSubcategory("determiner_form"), "GenderAgreement");
  assert.equal(categoryOfSubcategory("er_e_ez_confusion"), "Grammar");
  assert.equal(categoryOfSubcategory("word_order"), "Syntax");
  assert.equal(categoryOfSubcategory("liaison_elision"), null);
});
