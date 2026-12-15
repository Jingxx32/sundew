import { test } from "node:test";
import assert from "node:assert/strict";

import { matchTasks, pickFreeSets } from "./import-plan";

// Invented text: never an exam prompt.
const BASE =
  "Vous organisez une fête pour l'anniversaire de votre voisine et vous invitez tous les habitants de l'immeuble à venir samedi soir dans la cour.";

test("matchTasks reuses a row when a sentence was added or accents differ", () => {
  const plan = matchTasks(
    [{ id: "row-1", tache: 1, matchText: BASE }],
    [
      { key: "a", tache: 1, matchText: `${BASE} Précisez l'heure et ce que chacun doit apporter.` },
      { key: "b", tache: 1, matchText: BASE.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase() },
      { key: "c", tache: 2, matchText: BASE },
      { key: "d", tache: 1, matchText: "Racontez votre premier jour dans une nouvelle ville et expliquez ce qui vous a surpris." },
    ],
  );
  assert.equal(plan.get("a"), "row-1");
  assert.equal(plan.get("b"), "row-1");
  assert.equal(plan.get("c"), null); // another Tâche never matches
  assert.equal(plan.get("d"), null);
});

test("matchTasks prefers the exact copy when a longer row also contains the text", () => {
  const longer = `${BASE} Précisez l'heure, le lieu exact et ce que chacun doit apporter pour le repas.`;
  const plan = matchTasks(
    [
      { id: "long", tache: 1, matchText: longer },
      { id: "short", tache: 1, matchText: BASE },
    ],
    [
      { key: "s", tache: 1, matchText: BASE },
      { key: "l", tache: 1, matchText: longer },
    ],
  );
  assert.equal(plan.get("s"), "short");
  assert.equal(plan.get("l"), "long");
});

test("pickFreeSets takes the two newest translated sets from different months", () => {
  assert.deepEqual(
    pickFreeSets([
      { key: "s1", month: "2026-12", translated: false },
      { key: "s2", month: "2026-12", translated: true },
      { key: "s3", month: "2026-12", translated: true },
      { key: "s4", month: "2026-11", translated: true },
    ]),
    ["s2", "s4"],
  );
});
