import assert from "node:assert/strict";
import test from "node:test";
import { narrowToChange } from "./narrow-error";

const cases: [name: string, before: [string, string], after: [string, string]][] = [
  ["one wrong word in a long quote", ["la collègue avec que je déjeune", "la collègue avec qui je déjeune"], ["que", "qui"]],
  ["same words only at the start", ["aussi long comme", "aussi long que"], ["comme", "que"]],
  ["same words only at the end", ["est déjà parti", "était déjà parti"], ["est", "était"]],
  ["swapped words", ["je toujours prends le bus", "je prends toujours le bus"], ["toujours prends", "prends toujours"]],
  ["two words become one", ["de le cinéma", "du cinéma"], ["de le", "du"]],
  ["a missing word keeps the next word", ["acheter voiture d'occasion", "acheter une voiture d'occasion"], ["voiture", "une voiture"]],
  ["a missing last word keeps the one before", ["il ne vient", "il ne vient pas"], ["vient", "vient pas"]],
  ["an extra word keeps the next word", ["je vais à chez Paul", "je vais chez Paul"], ["à chez", "chez"]],
  ["two changes keep everything between them", ["un petit maison blanc ici", "une petite maison blanche ici"], ["un petit maison blanc", "une petite maison blanche"]],
  ["one word stays as it is", ["gentil", "gentille"], ["gentil", "gentille"]],
  ["a full rewrite stays as it is", ["Réponds vite", "Merci beaucoup"], ["Réponds vite", "Merci beaucoup"]],
  ["no change stays as it is", ["Il y a", "Il y a"], ["Il y a", "Il y a"]],
  ["an empty correction stays as it is", ["des", ""], ["des", ""]],
];

for (const [name, [original, correction], [narrowOriginal, narrowCorrection]] of cases) {
  test(name, () => {
    const got = narrowToChange(original, correction);
    assert.deepEqual([got.original, got.correction], [narrowOriginal, narrowCorrection]);
    assert.equal(original.slice(got.offset, got.offset + got.original.length), got.original);
    // Putting the short version back must give the same corrected sentence.
    const rebuilt =
      original.slice(0, got.offset) + got.correction + original.slice(got.offset + got.original.length);
    assert.equal(rebuilt, correction);
  });
}
