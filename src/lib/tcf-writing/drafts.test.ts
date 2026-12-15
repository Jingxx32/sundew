import { test } from "node:test";
import assert from "node:assert/strict";

import { decodeDrafts, draftKey, encodeDrafts, peekDrafts } from "./drafts";

test("drafts round-trip and reject anything else", () => {
  const d = { texts: ["Bonjour Paul,", "", "Selon le premier document…"] as [string, string, string], remaining: 1234 };
  assert.deepEqual(decodeDrafts(encodeDrafts(d)), d);
  assert.equal(decodeDrafts(null), null);
  assert.equal(decodeDrafts("not json"), null);
  assert.equal(decodeDrafts(JSON.stringify({ texts: ["a", "b"], remaining: 10 })), null);
  assert.equal(decodeDrafts(JSON.stringify({ texts: ["a", "b", "c"], remaining: 99999 }))!.remaining, 3600);
  assert.equal(decodeDrafts(JSON.stringify({ texts: ["a", "b", "c"], remaining: -5 }))!.remaining, 0);
  assert.deepEqual(peekDrafts(encodeDrafts(d)), { written: 2 });
  assert.notEqual(draftKey("user-a", "att-1"), draftKey("user-b", "att-1"));
});
