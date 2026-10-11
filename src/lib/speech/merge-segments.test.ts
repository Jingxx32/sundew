import assert from "node:assert/strict";
import test from "node:test";
import { mergeSegments, type SegmentAssessment } from "./merge-segments";

function segment(transcript: string, score: number): SegmentAssessment {
  const words = transcript.split(" ").filter(Boolean).map((word) => ({
    word, accuracyScore: score, errorType: "None", phonemes: [],
  }));
  return { transcript, accuracyScore: score, fluencyScore: score, completenessScore: 100, pronunciationScore: score, words };
}

test("joins segments in order and weights scores by word count", () => {
  const merged = mergeSegments([
    segment("Bonjour.", 60),
    segment("Combien coûte l'atelier", 90),
  ]);
  assert.equal(merged?.transcript, "Bonjour. Combien coûte l'atelier");
  assert.deepEqual(merged?.words.map((w) => w.word), ["Bonjour.", "Combien", "coûte", "l'atelier"]);
  assert.equal(merged?.accuracyScore, 82.5);
  assert.equal(merged?.completenessScore, 100);
});

test("ignores empty segments and returns null when nothing was said", () => {
  assert.equal(mergeSegments([]), null);
  assert.equal(mergeSegments([segment(" ", 50)]), null);
  assert.equal(mergeSegments([segment("", 10), segment("Merci", 80)])?.accuracyScore, 80);
});
