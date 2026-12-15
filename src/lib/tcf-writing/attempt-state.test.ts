import { test } from "node:test";
import assert from "node:assert/strict";

import { attemptReadyToScore, examAiCalls, scoreCap } from "./attempt-state";

test("attemptReadyToScore", () => {
  assert.equal(attemptReadyToScore(["ready", "ready", "ready"]), "score");
  assert.equal(attemptReadyToScore(["ready", null, "ready"]), "score"); // empty task: no call, still scored
  assert.equal(attemptReadyToScore([null, null, null]), "empty");
  assert.equal(attemptReadyToScore(["ready", "pending", "ready"]), "wait");
  assert.equal(attemptReadyToScore(["ready", "failed", "ready"]), "failed");
  assert.equal(attemptReadyToScore(["pending", "failed", null]), "wait");
});

test("examAiCalls: one review per answered task, plus the set score", () => {
  assert.equal(examAiCalls(3), 4);
  assert.equal(examAiCalls(1), 2);
  assert.equal(examAiCalls(0), 0); // nothing to grade: no call, no score call
});

test("scoreCap: each unanswered task takes its third of 20 off the ceiling", () => {
  assert.equal(scoreCap(3), 20);
  assert.equal(scoreCap(2), 13);
  assert.equal(scoreCap(1), 6);
  assert.equal(scoreCap(0), 0);
});
