import { test } from "node:test";
import assert from "node:assert/strict";

import { reviewSkillForLocator, skillFromLocator } from "./skill";

test("unsorted locators are reviewed under listening", () => {
  assert.equal(reviewSkillForLocator("CE-T1-Q5"), "reading");
  assert.equal(reviewSkillForLocator("CO-T1-Q5"), "listening");
  assert.equal(reviewSkillForLocator(null), "listening");
  assert.equal(reviewSkillForLocator("XX-T1-Q1"), "listening");
});

test("locators name their skill", () => {
  assert.equal(skillFromLocator("CO-T13-Q30"), "listening");
  assert.equal(skillFromLocator("CE-T1-Q5"), "reading");
  assert.equal(skillFromLocator(null), null);
  assert.equal(skillFromLocator("XX-T1-Q1"), null);
});
