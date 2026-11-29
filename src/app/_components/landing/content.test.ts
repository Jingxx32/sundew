import assert from "node:assert/strict";
import test from "node:test";
import { ERROR_TAXONOMY } from "@/lib/taxonomy";
import { FEATURE_CARDS, featureTag, landingCta, landingFeatureCards } from "./content";

test("cards a guest can open say so, unless guest access is off", () => {
  assert.equal(featureTag({ inGuestTour: true }, true), "In the guest tour");
  assert.equal(featureTag({ inGuestTour: true }, false), "For members");
  assert.equal(featureTag({ inGuestTour: false }, true), "Invite only");
  assert.equal(featureTag({ inGuestTour: false }, false), "Invite only");
});

test("guest-visible cards come first", () => {
  for (const cards of [landingFeatureCards(true), landingFeatureCards(false)]) {
    const firstLocked = cards.findIndex((card) => !card.inGuestTour);
    assert.ok(cards.slice(firstLocked).every((card) => !card.inGuestTour));
  }
});

test("the TCF card joins the guest tour only while test 1 is open", () => {
  const on = landingFeatureCards(true).find((c) => c.key === "tcf")!;
  const off = landingFeatureCards(false).find((c) => c.key === "tcf")!;
  assert.equal(featureTag(on, true), "In the guest tour");
  assert.equal(featureTag(off, true), "Invite only");
});

test("the writing card's taxonomy numbers come from the taxonomy itself", () => {
  const categories = Object.values(ERROR_TAXONOMY);
  const types = categories.reduce((n, c) => n + Object.keys(c.subcategories).length, 0);
  const writing = FEATURE_CARDS.find((card) => card.key === "writing");
  assert.ok(writing?.body.includes(`${categories.length}-category`));
  assert.ok(writing?.body.includes(`${types} error types`));
});

test("the landing CTA continues a guest's demo, else starts one or falls back to sign-in", () => {
  assert.equal(landingCta("guest", true), "continue");
  assert.equal(landingCta("guest", false), "continue");
  assert.equal(landingCta("visitor", true), "guest-start");
  assert.equal(landingCta("visitor", false), "sign-in");
});
