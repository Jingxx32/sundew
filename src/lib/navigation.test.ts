import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_NAVIGATION,
  ME_NAVIGATION,
  SKILL_NAVIGATION,
  TODAY_NAVIGATION,
  TOOLS_NAVIGATION,
  activeSkill,
  isNavigationItemActive,
} from "./navigation";

test("each skill tab owns its routes", () => {
  assert.equal(activeSkill("/listening"), "listening");
  assert.equal(activeSkill("/listening/notebook"), "listening");
  assert.equal(activeSkill("/reading"), "reading");
  assert.equal(activeSkill("/practice/abc/feedback"), "writing");
  assert.equal(activeSkill("/speaking/task-2"), "speaking");
});

test("shared pages light no skill tab", () => {
  for (const p of ["/today", "/review", "/vocabulary", "/progress", "/library"]) assert.equal(activeSkill(p), null);
});

test("a prefix of another word is not a match", () => {
  assert.equal(activeSkill("/listening-extra"), null);
  assert.equal(activeSkill("/practices"), null);
});

test("header items keep the agreed order, labels and routes", () => {
  const pairs = (items: { label: string; href: string }[]) => items.map((i) => [i.label, i.href]);
  assert.deepEqual(pairs(SKILL_NAVIGATION), [
    ["Listening", "/listening"],
    ["Reading", "/reading"],
    ["Writing", "/practice"],
    ["Speaking", "/speaking"],
  ]);
  assert.deepEqual(pairs(TOOLS_NAVIGATION), [
    ["Vocabulary", "/vocabulary"],
    ["Notebook", "/notebook"],
    ["Conjugation", "/conjugation"],
    ["Quiz & cloze", "/quiz"],
    ["Library", "/library"],
  ]);
  assert.deepEqual(pairs(ME_NAVIGATION), [
    ["Progress", "/progress"],
    ["Settings", "/settings"],
    ["Account", "/account"],
  ]);
  assert.deepEqual(pairs(ADMIN_NAVIGATION), [["Invites", "/admin/invites"]]);
});

test("locked items carry the feature guests lack", () => {
  const feature = (label: string) =>
    [...SKILL_NAVIGATION, ...TOOLS_NAVIGATION].find((i) => i.label === label)?.feature;
  assert.equal(feature("Listening"), undefined);
  assert.equal(feature("Reading"), undefined);
  assert.equal(feature("Writing"), "writing");
  assert.equal(feature("Speaking"), "speaking");
  assert.equal(feature("Quiz & cloze"), "quiz");
});

test("tool and account items own their sub-routes", () => {
  const owner = (pathname: string) =>
    [...TOOLS_NAVIGATION, ...ME_NAVIGATION, ...ADMIN_NAVIGATION].find((i) => isNavigationItemActive(i, pathname))?.label;
  assert.equal(owner("/vocabulary/review"), "Vocabulary");
  assert.equal(owner("/documents/abc"), "Library");
  assert.equal(owner("/admin/invites"), "Invites");
  assert.equal(owner("/settings"), "Settings");
  assert.equal(owner("/today"), undefined);
  assert.equal(isNavigationItemActive(TODAY_NAVIGATION, "/today"), true);
  assert.equal(isNavigationItemActive(TODAY_NAVIGATION, "/review/session"), true);
  assert.equal(isNavigationItemActive(TODAY_NAVIGATION, "/listening"), false);
});
