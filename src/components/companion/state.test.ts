import assert from "node:assert/strict";
import test from "node:test";
import { clampPosition, companionReducer, INITIAL_STATE, panelPlacement, type CompanionState } from "./state";

const ask = { questionId: "q1", chosen: null, revealed: false, locked: false };
const awake: CompanionState = { ...INITIAL_STATE };

test("while sleeping the pet ignores the panel and look-ups", () => {
  const asleep = companionReducer(awake, { type: "page", ask: null, sleeping: true });
  assert.equal(asleep.mood, "sleep");
  assert.equal(companionReducer(asleep, { type: "openPanel" }).panelOpen, false);
  assert.equal(companionReducer(asleep, { type: "togglePanel" }).panelOpen, false);
  assert.equal(companionReducer(asleep, { type: "lookedUp" }).mood, "sleep");
  assert.equal(companionReducer(asleep, { type: "idleTimeout" }).mood, "sleep");
});

test("falling asleep closes an open panel; waking returns to idle", () => {
  const open = companionReducer(awake, { type: "openPanel", tab: "dictionary" });
  const asleep = companionReducer(open, { type: "page", ask: null, sleeping: true });
  assert.equal(asleep.panelOpen, false);
  assert.equal(companionReducer(asleep, { type: "page", ask, sleeping: false }).mood, "idle");
});

test("a page without Ask moves the panel back to the dictionary tab", () => {
  const onAsk = companionReducer(companionReducer(awake, { type: "page", ask, sleeping: false }), { type: "openPanel", tab: "ask" });
  assert.equal(onAsk.tab, "ask");
  assert.equal(companionReducer(onAsk, { type: "page", ask: null, sleeping: false }).tab, "dictionary");
  assert.equal(companionReducer(awake, { type: "openPanel", tab: "ask" }).tab, "dictionary");
});

test("reactions: look-up reaches, mark hops, settle returns to idle", () => {
  const reach = companionReducer(awake, { type: "lookedUp" });
  assert.equal(reach.mood, "reach");
  assert.equal(companionReducer(reach, { type: "settle" }).mood, "idle");
  assert.equal(companionReducer(awake, { type: "marked" }).mood, "hop");
});

test("strolls only when idle with the panel closed", () => {
  assert.equal(companionReducer(awake, { type: "idleTimeout" }).mood, "stroll");
  const open = companionReducer(awake, { type: "openPanel" });
  assert.equal(companionReducer(open, { type: "idleTimeout" }).mood, "idle");
});

test("clampPosition keeps the pet on screen", () => {
  assert.deepEqual(clampPosition({ x: 5000, y: -20 }, { w: 1280, h: 800 }, 64), { x: 1216, y: 0 });
  assert.deepEqual(clampPosition({ x: 100, y: 200 }, { w: 1280, h: 800 }, 64), { x: 100, y: 200 });
  assert.deepEqual(clampPosition({ x: 300, y: 780 }, { w: 390, h: 800 }, 64, 76), { x: 300, y: 660 });
});

test("no stroll on pages where the learner reads or answers", () => {
  const onQuestion = companionReducer(awake, { type: "page", ask, sleeping: false, still: false });
  assert.equal(companionReducer(onQuestion, { type: "idleTimeout" }).mood, "idle");
  const reading = companionReducer(awake, { type: "page", ask: null, sleeping: false, still: true });
  assert.equal(companionReducer(reading, { type: "idleTimeout" }).mood, "idle");
  const dashboard = companionReducer(awake, { type: "page", ask: null, sleeping: false, still: false });
  assert.equal(companionReducer(dashboard, { type: "idleTimeout" }).mood, "stroll");
});

test("the panel stays inside the viewport wherever the pet is", () => {
  const viewport = { w: 1280, h: 800 };
  assert.deepEqual(panelPlacement({ x: 1192, y: 700 }, viewport), { sheet: false, right: 24, top: 132, width: 380, height: 560 });
  // No room above or below without covering the pet: the panel opens beside it.
  assert.deepEqual(panelPlacement({ x: 1192, y: 330 }, viewport), { sheet: false, right: 96, top: 82, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 1192, y: 420 }, viewport), { sheet: false, right: 96, top: 172, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 40, y: 330 }, viewport), { sheet: false, left: 112, top: 82, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 40, y: 40 }, viewport), { sheet: false, left: 40, top: 112, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 300, y: 600 }, { w: 390, h: 844 }), { sheet: true });
});
