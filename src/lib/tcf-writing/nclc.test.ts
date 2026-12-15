import { test } from "node:test";
import assert from "node:assert/strict";

import { nclcForScore } from "./nclc";

test("nclcForScore follows the TCF Canada writing table", () => {
  const cases: Array<[number, number | null]> = [
    [20, 10], [16, 10], [15, 9], [14, 9], [13, 8], [12, 8], [11, 7], [10, 7],
    [9, 6], [7, 6], [6, 5], [5, 4], [4, 4], [3, null], [0, null],
  ];
  for (const [score, nclc] of cases) assert.equal(nclcForScore(score), nclc, `score ${score}`);
  assert.throws(() => nclcForScore(21), RangeError);
  assert.throws(() => nclcForScore(7.5), RangeError);
});
