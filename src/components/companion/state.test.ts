import assert from "node:assert/strict";
import test from "node:test";
import { answerReaction, clampPosition, companionReducer, facingInward, INITIAL_STATE, panelPlacement, petMood, petSize, type CompanionState, type Reaction, type TutorActivity } from "./state";

const ask = { questionId: "q1", chosen: null, revealed: false, locked: false };
const awake: CompanionState = { ...INITIAL_STATE };

test("while sleeping the pet ignores the panel and look-ups", () => {
  const asleep = companionReducer(awake, { type: "page", ask: null, sleeping: true });
  assert.equal(petMood(asleep), "sleep");
  assert.equal(companionReducer(asleep, { type: "openPanel" }).panelOpen, false);
  assert.equal(companionReducer(asleep, { type: "togglePanel" }).panelOpen, false);
  assert.equal(petMood(companionReducer(asleep, { type: "react", reaction: "look" })), "sleep");
  assert.equal(petMood(companionReducer(asleep, { type: "idleTimeout" })), "sleep");
});

test("falling asleep closes an open panel; handing in wakes the duck", () => {
  const open = companionReducer(awake, { type: "openPanel", tab: "dictionary" });
  const asleep = companionReducer(open, { type: "page", ask: null, sleeping: true });
  assert.equal(asleep.panelOpen, false);
  assert.equal(petMood(companionReducer(asleep, { type: "page", ask, sleeping: false })), "wake");
});

test("a page without Ask moves the panel back to the dictionary tab", () => {
  const onAsk = companionReducer(companionReducer(awake, { type: "page", ask, sleeping: false }), { type: "openPanel", tab: "ask" });
  assert.equal(onAsk.tab, "ask");
  assert.equal(companionReducer(onAsk, { type: "page", ask: null, sleeping: false }).tab, "dictionary");
  assert.equal(companionReducer(awake, { type: "openPanel", tab: "ask" }).tab, "dictionary");
});

test("reactions: look-up listens, mark hops, settle returns to idle", () => {
  const look = companionReducer(awake, { type: "react", reaction: "look" });
  assert.equal(petMood(look), "listen");
  assert.equal(petMood(companionReducer(look, { type: "settle" })), "idle");
  assert.equal(petMood(companionReducer(awake, { type: "react", reaction: "hop" })), "hop");
});

test("sips or walks only when idle with the panel closed", () => {
  assert.equal(petMood(companionReducer(awake, { type: "idleTimeout" })), "sip");
  const open = companionReducer(awake, { type: "openPanel" });
  assert.equal(petMood(companionReducer(open, { type: "idleTimeout" })), "idle");
});

const page = (s: CompanionState, questionId: string | null, sleeping = false) =>
  companionReducer(s, { type: "page", ask: questionId ? { ...ask, questionId } : null, sleeping });
const tutor = (s: CompanionState, activity: TutorActivity) => companionReducer(s, { type: "tutor", activity });
const react = (s: CompanionState, reaction: Reaction) => companionReducer(s, { type: "react", reaction });
const settle = (s: CompanionState) => companionReducer(s, { type: "settle" });

test("a reaction plays over the tutor state, then settles back to it", () => {
  const typing = tutor(awake, "listen");
  assert.equal(petMood(react(typing, "hop")), "hop");
  assert.equal(petMood(settle(react(typing, "hop"))), "listen");
  assert.equal(petMood(react(react(awake, "right"), "hop")), "hop");
});

test("a busy tutor ignores other reactions until it finishes", () => {
  const thinking = tutor(react(awake, "right"), "think");
  assert.equal(petMood(thinking), "think");
  assert.equal(petMood(react(thinking, "wrong")), "think");
  assert.equal(petMood(tutor(tutor(thinking, "talk"), "saved")), "talk");
  assert.equal(petMood(tutor(thinking, "done")), "done");
  assert.equal(petMood(settle(tutor(thinking, "spill"))), "idle");
  assert.equal(petMood(tutor(awake, "saved")), "hop");
});

test("another question stops the tutor state and the reaction; the same question keeps them", () => {
  const q1 = page(awake, "q1");
  assert.equal(petMood(page(tutor(q1, "think"), "q2")), "idle");
  assert.equal(petMood(page(react(q1, "right"), "q2")), "idle");
  assert.equal(petMood(page(react(q1, "right"), "q1")), "right");
});

test("handing in an exam wakes the duck; leaving one does not", () => {
  const exam = page(react(awake, "party"), null, true);
  assert.equal(petMood(exam), "sleep");
  assert.equal(petMood(page(exam, "q1")), "wake");
  const left = companionReducer(exam, { type: "leavePage" });
  assert.equal(left.sleeping, false);
  assert.equal(petMood(left), "idle");
});

test("only the third confident correct answer in a row is a milestone", () => {
  assert.equal(answerReaction(false, 0), "wrong");
  assert.equal(answerReaction(true, 0), "right"); // correct, but marked "not sure"
  assert.equal(answerReaction(true, 2), "right");
  assert.equal(answerReaction(true, 3), "party");
  assert.equal(answerReaction(true, 4), "right");
});

test("left alone, the duck sips, then walks, then sips", () => {
  const idle = (s: CompanionState) => companionReducer(s, { type: "idleTimeout" });
  const first = idle(awake);
  const second = idle(settle(first));
  assert.deepEqual([first, second, idle(settle(second))].map(petMood), ["sip", "walk", "sip"]);
});

test("a greeting, sip or walk under way stops when the learner opens a text; other reactions finish", () => {
  const openText = (s: CompanionState) => companionReducer(s, { type: "page", ask: null, sleeping: false, still: true });
  for (const reaction of ["hello", "sip", "walk"] as const) assert.equal(petMood(openText(react(awake, reaction))), "idle");
  assert.equal(petMood(openText(react(awake, "hop"))), "hop");
});

test("typing on does not change the state, so the page does not render again", () => {
  const typing = tutor(awake, "listen");
  assert.equal(tutor(typing, "listen"), typing);
});

test("clampPosition keeps the pet on screen", () => {
  assert.deepEqual(clampPosition({ x: 5000, y: -20 }, { w: 1280, h: 800 }, 64), { x: 1216, y: 0 });
  assert.deepEqual(clampPosition({ x: 100, y: 200 }, { w: 1280, h: 800 }, 64), { x: 100, y: 200 });
  assert.deepEqual(clampPosition({ x: 300, y: 780 }, { w: 390, h: 800 }, 64, 76), { x: 300, y: 660 });
});

test("the pet is 80 px on desktop and 64 px on phones, and an old saved position still fits", () => {
  assert.equal(petSize(768), 80);
  assert.equal(petSize(767), 64);
  assert.deepEqual(clampPosition({ x: 1216, y: 736 }, { w: 1280, h: 800 }, petSize(1280)), { x: 1200, y: 720 });
});

test("the pet faces the middle of the screen", () => {
  assert.equal(facingInward(1176, 1280), "left");
  assert.equal(facingInward(40, 1280), "right");
});

test("no sip or walk on pages where the learner reads or answers", () => {
  const onQuestion = companionReducer(awake, { type: "page", ask, sleeping: false, still: false });
  assert.equal(petMood(companionReducer(onQuestion, { type: "idleTimeout" })), "idle");
  const reading = companionReducer(awake, { type: "page", ask: null, sleeping: false, still: true });
  assert.equal(petMood(companionReducer(reading, { type: "idleTimeout" })), "idle");
  const dashboard = companionReducer(awake, { type: "page", ask: null, sleeping: false, still: false });
  assert.equal(petMood(companionReducer(dashboard, { type: "idleTimeout" })), "sip");
});

test("the panel stays inside the viewport wherever the pet is", () => {
  const viewport = { w: 1280, h: 800 };
  assert.deepEqual(panelPlacement({ x: 1176, y: 696 }, viewport), { sheet: false, beside: false, right: 24, top: 128, width: 380, height: 560 });
  // No room above or below without covering the pet: the panel opens beside it.
  assert.deepEqual(panelPlacement({ x: 1176, y: 330 }, viewport), { sheet: false, beside: true, right: 112, top: 90, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 1176, y: 420 }, viewport), { sheet: false, beside: true, right: 112, top: 180, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 40, y: 330 }, viewport), { sheet: false, beside: true, left: 128, top: 90, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 40, y: 40 }, viewport), { sheet: false, beside: false, left: 40, top: 128, width: 380, height: 560 });
  assert.deepEqual(panelPlacement({ x: 300, y: 600 }, { w: 390, h: 844 }), { sheet: true });
});
