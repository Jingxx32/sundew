import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SPEAKING_CATEGORIES, SPEAKING_TAGS, speakingCategory, speakingRoleTag, speakingShapeTag, speakingTag } from "./constants";

describe("tcf-speaking constants", () => {
  it("classifies Tâche 2 interlocutor roles from prompt openings", () => {
    assert.equal(speakingRoleTag("Je suis votre voisin(e). Vous venez d’emménager."), "neighbour");
    assert.equal(speakingRoleTag("Je suis votre collègue. J’organise des séances de yoga."), "colleague");
    assert.equal(speakingRoleTag("Je suis votre ami(e). Je vis en colocation."), "friend");
    assert.equal(speakingRoleTag("Je travaille à l’accueil d’un club sportif."), "staff");
    assert.equal(speakingRoleTag("Je suis parent d’élève. Nos enfants vont à la même école."), "other");
  });

  it("classifies Tâche 3 question shapes", () => {
    assert.equal(speakingShapeTag("Il faut protéger les animaux. Êtes-vous d’accord avec cette affirmation ?"), "agree");
    assert.equal(speakingShapeTag("Lire est une perte de temps. Qu’en pensez-vous ?"), "opinion");
    assert.equal(speakingShapeTag("Pour quelles raisons voudrait-on un animal domestique chez soi ?"), "open");
  });

  it("resolves category and tag codes", () => {
    assert.equal(speakingCategory(2, "HOUSING")?.label, "Housing & neighbours");
    assert.equal(speakingCategory(3, "TECH")?.label, "Technology & media");
    assert.equal(speakingTag(2, "staff")?.label, "A professional");
    assert.equal(speakingTag(3, "agree")?.label, "Agree or disagree");
    assert.equal(SPEAKING_CATEGORIES[2].length, 9);
    assert.equal(SPEAKING_CATEGORIES[3].length, 8);
    assert.equal(SPEAKING_TAGS[2].length, 5);
    assert.equal(SPEAKING_TAGS[3].length, 3);
  });
});
