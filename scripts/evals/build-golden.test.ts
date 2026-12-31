import assert from "node:assert/strict";
import test from "node:test";
import { buildGoldenCase, type ErrorInjection } from "./build-golden";

const CLEAN = "J'ai vu des amis et acheté de bons livres, puis des fleurs.";

const build = (injection: Partial<ErrorInjection>) =>
  buildGoldenCase({
    id: "case",
    split: "test",
    level: "B1",
    taskPrompt: "Say what you did.",
    cleanFr: CLEAN,
    injections: [{ find: "des", replace: "de", subcategory: "partitive", ...injection }],
  });

test("occurrence picks which repeated word gets the error", () => {
  const { contentFr, expectedErrors } = build({ occurrence: 2 });
  assert.equal(contentFr, "J'ai vu des amis et acheté de bons livres, puis de fleurs.");
  assert.deepEqual([expectedErrors[0].start, expectedErrors[0].end], [48, 50]);
});

test("a repeated word without an occurrence is refused, since the target is ambiguous", () => {
  assert.throws(() => build({}), /appears multiple times/);
});

test("an occurrence past the last one is refused", () => {
  assert.throws(() => build({ occurrence: 3 }), /occurrence 3/);
});

test("the split is copied to the built case", () => {
  assert.equal(build({ occurrence: 1 }).split, "test");
});
