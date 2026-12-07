import assert from "node:assert/strict";
import test from "node:test";
import { landingCta } from "./content";

test("the landing CTA continues a guest's demo, else starts one or falls back to sign-in", () => {
  assert.equal(landingCta("guest", true), "continue");
  assert.equal(landingCta("guest", false), "continue");
  assert.equal(landingCta("visitor", true), "guest-start");
  assert.equal(landingCta("visitor", false), "sign-in");
});
