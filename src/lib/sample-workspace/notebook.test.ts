import assert from "node:assert/strict";
import test from "node:test";
import { planSampleNotes, type AuthorNote } from "./notebook";

function note(over: Partial<AuthorNote>): AuthorNote {
  return { kind: "grammar", lemma: "x", byEar: false, comprehensionTag: null, point: "p", front: "f", back: "b", sourceLocator: "CO-T1-Q1", ...over };
}

test("copies only test 1–2 cards whose locator still resolves, fresh and due now", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const notes = [note({ sourceLocator: "CO-T1-Q5" }), note({ sourceLocator: "CO-T2-Q1" }), note({ sourceLocator: "CE-T1-Q9" }), note({ sourceLocator: null })];
  const planned = planSampleNotes(notes, new Map([["CO-T1-Q5", "q-5"], ["CO-T2-Q1", "q-2-1"]]), "guest-1", now, () => "id");
  assert.equal(planned.length, 2);
  assert.deepEqual(
    { userId: planned[0].userId, sourceQuestionId: planned[0].sourceQuestionId, box: planned[0].box, dueAt: planned[0].dueAt, status: planned[0].status },
    { userId: "guest-1", sourceQuestionId: "q-5", box: 1, dueAt: now, status: "active" },
  );
  assert.equal(planned[0].sourceMessageId, null);
  assert.equal(planned[0].vocabularyGapId, null);
  assert.equal(planSampleNotes([note({ kind: "vocabulary", sourceLocator: "CO-T1-Q5" })], new Map([["CO-T1-Q5", "q-5"]]), "g", now, () => "id").length, 0);
});

test("a locator for another test is skipped even if the map resolves it", () => {
  const planned = planSampleNotes([note({ sourceLocator: "CO-T3-Q1" }), note({ sourceLocator: "CO-T12-Q1" })], new Map([["CO-T3-Q1", "q"], ["CO-T12-Q1", "q"]]), "g", new Date(), () => "id");
  assert.equal(planned.length, 0);
});
