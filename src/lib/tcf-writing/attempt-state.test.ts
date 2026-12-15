import { test } from "node:test";
import assert from "node:assert/strict";

import { attemptReadyToScore } from "./attempt-state";

test("attemptReadyToScore", () => {
  assert.equal(attemptReadyToScore(["ready", "ready", "ready"]), "score");
  assert.equal(attemptReadyToScore(["ready", null, "ready"]), "score"); // empty task: no call, still scored
  assert.equal(attemptReadyToScore([null, null, null]), "empty");
  assert.equal(attemptReadyToScore(["ready", "pending", "ready"]), "wait");
  assert.equal(attemptReadyToScore(["ready", "failed", "ready"]), "failed");
  assert.equal(attemptReadyToScore(["pending", "failed", null]), "wait");
});
