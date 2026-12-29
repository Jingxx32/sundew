import { test } from "node:test";
import assert from "node:assert/strict";

import { tidyOcr } from "./tidy-ocr";

// Invented text that keeps the shape of the real slips; the bank is copyrighted.
test("gives every list item the same mark and keeps the gaps around the list", () => {
  assert.deepEqual(tidyOcr("Chez Lucette\n\n+. Soupes\n*- Quiches\n- Tartes salées\n. Salades\n\nOuvert à 12 :30\n"), [
    "Chez Lucette", "", "- Soupes", "- Quiches", "- Tartes salées", "- Salades", "", "Ouvert à 12:30",
  ]);
});

test("keeps a lone plus sign and drops a gap inside a sentence", () => {
  assert.deepEqual(tidyOcr("Nuit\n+ petit déjeuner\n\nLe parking est ouvert\n\naux clients."), [
    "Nuit", "+ petit déjeuner", "", "Le parking est ouvert", "aux clients.",
  ]);
});
