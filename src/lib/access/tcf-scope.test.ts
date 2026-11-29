import assert from "node:assert/strict";
import test from "node:test";
import { guestTcfSampleEnabled, isTestNumberInScope, tcfAccessFor } from "./tcf-scope";

test("members always get full TCF access", () => {
  assert.equal(tcfAccessFor("full", false), "full");
  assert.equal(tcfAccessFor("admin", true), "full");
});

test("guests get the sample tests only while the switch is on", () => {
  assert.equal(tcfAccessFor("guest", true), "sample");
  assert.equal(tcfAccessFor("guest", false), "none");
});

test("the switch is on unless explicitly false", () => {
  assert.equal(guestTcfSampleEnabled({}), true);
  assert.equal(guestTcfSampleEnabled({ GUEST_TCF_SAMPLE_ENABLED: "false" }), false);
  assert.equal(guestTcfSampleEnabled({ GUEST_TCF_SAMPLE_ENABLED: "true" }), true);
});

test("sample scope admits tests 1 and 2 only", () => {
  assert.equal(isTestNumberInScope("sample", 1), true);
  assert.equal(isTestNumberInScope("sample", 2), true);
  assert.equal(isTestNumberInScope("sample", 3), false);
  assert.equal(isTestNumberInScope("full", 37), true);
  assert.equal(isTestNumberInScope("none", 1), false);
});
