import { test } from "node:test";
import assert from "node:assert/strict";

import { acceptedForms, conjugate } from "./source";

test("je + pouvoir is the usual peux, and the literary puis is still accepted", () => {
  assert.equal(conjugate("pouvoir", "présent", 0), "peux");
  assert.deepEqual(acceptedForms("pouvoir", "présent", 0), ["peux", "puis"]);
  assert.deepEqual(acceptedForms("pouvoir", "présent", 1), ["peux"]);
});
