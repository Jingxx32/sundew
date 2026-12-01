import assert from "node:assert/strict";
import test from "node:test";
import { extractWords } from "./bank-words";

test("elision is stripped and OCR-joined sentences split", () => {
  assert.deepEqual(extractWords("L’homme qu'il a vu… problèmes.Et donc"), ["homme", "il", "a", "vu", "problèmes", "et", "donc"]);
});

test("aujourd'hui and hyphenated words stay whole", () => {
  assert.deepEqual(extractWords("Aujourd’hui, c'est peut-être Marie."), ["aujourd'hui", "est", "peut-être", "marie"]);
});

test("single letters other than a, à, y, ô and digits are dropped", () => {
  assert.deepEqual(extractWords("Il y a 3 ans à Lyon"), ["il", "y", "a", "ans", "à", "lyon"]);
});

test("each word appears once, in order of first appearance", () => {
  assert.deepEqual(extractWords("le chat et le chien et le chat"), ["le", "chat", "et", "chien"]);
});
