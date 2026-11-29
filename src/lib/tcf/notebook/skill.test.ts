import { test } from "node:test";
import assert from "node:assert/strict";

import { skillFromLocator } from "./skill";

test("locators name their skill", () => {
  assert.equal(skillFromLocator("CO-T13-Q30"), "listening");
  assert.equal(skillFromLocator("CE-T1-Q5"), "reading");
  assert.equal(skillFromLocator(null), null);
  assert.equal(skillFromLocator("XX-T1-Q1"), null);
});
