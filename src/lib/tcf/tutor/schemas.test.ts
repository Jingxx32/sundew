import { test } from "node:test";
import assert from "node:assert/strict";

import { BODY_MAX, normalizeProposal, validateReviewItem, type Proposal } from "./schemas";
import type { NoteLine } from "../notebook/rules";

const existing: NoteLine[] = [
  { id: "n0", kind: "grammar", point: "bien que + subjonctif", lemma: null, comprehensionTag: null, sourceLocator: null, createdAt: new Date() },
  { id: "n1", kind: "vocabulary", point: "manquer à qqn", lemma: "manquer", comprehensionTag: null, sourceLocator: null, createdAt: new Date() },
];

const card = (over: Partial<NonNullable<Proposal["card"]>> = {}): NonNullable<Proposal["card"]> => ({
  kind: "vocabulary",
  comprehension_tag: "vocab",
  point: "se débrouiller",
  body: "**se débrouiller**: to manage on one's own.\n\n- Il se débrouille très bien.",
  lemma: "se débrouiller",
  by_ear: false,
  sentence: "Il se débrouille très bien.",
  topic: null,
  ...over,
});
const proposal = (over: Partial<Proposal>): Proposal => ({ result: "card", duplicate_index: null, card: card(), ...over });

test("none stays none", () => {
  assert.deepEqual(normalizeProposal(proposal({ result: "none", card: null }), existing), { type: "none" });
});

test("duplicate resolves through the index; a bad index becomes none", () => {
  assert.deepEqual(normalizeProposal(proposal({ result: "duplicate", duplicate_index: 1, card: null }), existing), {
    type: "duplicate",
    noteId: "n1",
    point: "manquer à qqn",
  });
  assert.deepEqual(normalizeProposal(proposal({ result: "duplicate", duplicate_index: 7, card: null }), existing), { type: "none" });
  assert.deepEqual(normalizeProposal(proposal({ result: "duplicate", duplicate_index: null, card: null }), existing), { type: "none" });
});

test("a card becomes a draft", () => {
  const out = normalizeProposal(proposal({}), existing);
  assert.equal(out.type, "draft");
  if (out.type === "draft") {
    assert.equal(out.draft.lemma, "se débrouiller");
    assert.equal(out.draft.comprehensionTag, "vocab");
    assert.equal(out.draft.byEar, false);
  }
});

test("vocabulary needs a lemma and a repeated lemma is a duplicate", () => {
  assert.deepEqual(normalizeProposal(proposal({ card: card({ lemma: null }) }), existing), { type: "none" });
  assert.deepEqual(normalizeProposal(proposal({ card: card({ lemma: " Manquer " }) }), existing), {
    type: "duplicate",
    noteId: "n1",
    point: "manquer à qqn",
  });
});

test("a grammar card drops lemma, byEar and sentence; an empty point is none", () => {
  const out = normalizeProposal(proposal({ card: card({ kind: "grammar", by_ear: true }) }), existing);
  assert.equal(out.type, "draft");
  if (out.type === "draft") {
    assert.equal(out.draft.lemma, null);
    assert.equal(out.draft.byEar, false);
    assert.equal(out.draft.sentence, null);
  }
  assert.deepEqual(normalizeProposal(proposal({ card: card({ point: "  " }) }), existing), { type: "none" });
});

test("a long body is cut to BODY_MAX characters, not dropped", () => {
  const out = normalizeProposal(proposal({ card: card({ body: "a".repeat(BODY_MAX + 500) }) }), existing);
  assert.equal(out.type, "draft");
  if (out.type === "draft") assert.equal(out.draft.body.length, BODY_MAX);
});

test("an empty body is none", () => {
  assert.deepEqual(normalizeProposal(proposal({ card: card({ body: "  " }) }), existing), { type: "none" });
});

test("a topic of another kind or unknown id becomes null", () => {
  for (const topic of ["tense_mood", "nonsense"]) {
    const out = normalizeProposal(proposal({ card: card({ topic }) }), existing);
    assert.equal(out.type, "draft");
    if (out.type === "draft") assert.equal(out.draft.topic, null);
  }
});

test("a valid topic is kept", () => {
  const out = normalizeProposal(proposal({ card: card({ kind: "grammar", topic: "tense_mood" }) }), existing);
  assert.equal(out.type, "draft");
  if (out.type === "draft") assert.equal(out.draft.topic, "tense_mood");
});

const item = { stem: "Quel mot avez-vous entendu ?", options: ["un chat", "un chapeau", "un chien", "un champ"], answer: 2, spoken: "J'ai vu un chien." };

test("validateReviewItem accepts a well-formed item", () => {
  assert.deepEqual(validateReviewItem(item, "hearing"), item);
  assert.equal(validateReviewItem(item, "vocabulary")?.spoken, null);
});

test("validateReviewItem rejects malformed items", () => {
  assert.equal(validateReviewItem({ ...item, options: item.options.slice(0, 3) }, "vocabulary"), null);
  assert.equal(validateReviewItem({ ...item, options: ["un chat", "Un Chat", "un chien", "un champ"] }, "vocabulary"), null);
  assert.equal(validateReviewItem({ ...item, answer: 4 }, "vocabulary"), null);
  assert.equal(validateReviewItem({ ...item, stem: "  " }, "vocabulary"), null);
  assert.equal(validateReviewItem({ ...item, spoken: null }, "hearing"), null);
  assert.equal(validateReviewItem(null, "vocabulary"), null);
});

const cloze = { format: "cloze", instruction: "Complete with the right form.", sentence: "Il faut que tu ___ à l'heure.", en: "You have to be on time.", answers: ["sois"], spoken: null };
test("grammar cloze passes", () => assert.deepEqual(validateReviewItem(cloze, "grammar"), cloze));
test("a cloze with two blanks fails", () => assert.equal(validateReviewItem({ ...cloze, sentence: "Il ___ que tu ___." }, "grammar"), null));
test("a cloze answer inside the instruction fails", () => assert.equal(validateReviewItem({ ...cloze, instruction: "Use sois." }, "grammar"), null));
test("a cloze needs one to three short answers", () => {
  assert.equal(validateReviewItem({ ...cloze, answers: [] }, "grammar"), null);
  assert.equal(validateReviewItem({ ...cloze, answers: ["a", "b", "c", "d"] }, "grammar"), null);
  assert.equal(validateReviewItem({ ...cloze, answers: ["x".repeat(41)] }, "grammar"), null);
});
test("a hearing cloze needs spoken matching the filled sentence", () => {
  assert.equal(validateReviewItem({ ...cloze, spoken: "Il faut que tu sois à l'heure." }, "hearing")?.format, "cloze");
  assert.equal(validateReviewItem({ ...cloze, spoken: "Il faut partir." }, "hearing"), null);
});
test("comprehension rejects cloze", () => assert.equal(validateReviewItem(cloze, "comprehension"), null));
test("a cloze on a non-hearing card drops spoken", () =>
  assert.equal(validateReviewItem({ ...cloze, spoken: "Il faut que tu sois à l'heure." }, "grammar")?.spoken, null));
test("a short answer that only appears inside an instruction word passes", () => {
  assert.equal(validateReviewItem({ ...cloze, instruction: "Complete with the right pronoun.", sentence: "Je ___ vois.", en: "I see him.", answers: ["le"] }, "grammar")?.format, "cloze");
  assert.equal(validateReviewItem({ ...cloze, instruction: "Complete the sentence.", sentence: "J'___ veux.", en: "I want some.", answers: ["en"] }, "grammar")?.format, "cloze");
});
