import assert from "node:assert/strict";
import test from "node:test";
import { examMark, levelForMark, markLabel, nclcLabel } from "./rating";

test("every mark has one level, and the bands leave no gap", () => {
  const levels = Array.from({ length: 21 }, (_, mark) => levelForMark(mark));
  assert.deepEqual(levels, [
    "below_A1",
    "A1",
    ...Array(4).fill("A2"),
    ...Array(4).fill("B1"),
    ...Array(4).fill("B2"),
    ...Array(4).fill("C1"),
    ...Array(3).fill("C2"),
  ]);
});

test("an exam mark is the rounded average, and needs all three Tâches", () => {
  assert.equal(examMark([{ mark: 12 }, { mark: 9 }, { mark: 12 }]), 11);
  assert.equal(examMark([{ mark: 0 }, { mark: 0 }, { mark: 0 }]), 0);
  assert.equal(examMark([{ mark: 12 }, null, { mark: 12 }]), null);
  assert.equal(examMark([{ mark: 12 }, { mark: 9 }]), null);
});

test("low marks read as results", () => {
  assert.equal(nclcLabel(11), "NCLC 7");
  assert.equal(nclcLabel(3), "Below NCLC 4");
  assert.equal(markLabel(12), "B2 · 12/20");
  assert.equal(markLabel(0), "Below A1 · 0/20");
});
