import { test } from "node:test";
import assert from "node:assert/strict";

import { passageBlocks, reflowPassage } from "./reflow-passage";

/**
 * Fixtures are written for this test, not copied from the question bank: the
 * bank is copyrighted and this repo is public. Each one keeps the *shape* that
 * matters — where the source wrapped, which lines carry end punctuation, where
 * a salutation or signature sits — because that shape is what reflow reads.
 */

test("joins wrapped lines but keeps salutation and signature apart", () => {
  const passage = [
    "Papa.",
    "Je révise mon cours de",
    "physique chez Camille.",
    "Je rentre à 20 heures. Bises",
    "et à tout à l'heure.",
    "Théo",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Papa.",
    "Je révise mon cours de physique chez Camille.",
    "Je rentre à 20 heures. Bises et à tout à l'heure.",
    "Théo",
  ]);
});

test("breaks before a sign-off that carries no punctuation", () => {
  const passage = [
    "Manon, bonjour,",
    "C'est entendu, RV avec les",
    "voisines chez-moi le 12 mars",
    "pour un café",
    "Bisous",
    "Clara",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Manon, bonjour,",
    "C'est entendu, RV avec les voisines chez-moi le 12 mars pour un café",
    "Bisous\nClara",
  ]);
});

test("keeps a formal letter's four blocks", () => {
  const passage = [
    "Monsieur,",
    "Nous avons bien enregistré votre demande d'inscription",
    "pour un atelier du soir (Session de printemps). Vous nous",
    "avez transmis le formulaire rempli, mais il nous faut",
    "également une copie de votre pièce d'identité. Merci",
    "de nous la faire parvenir par voie postale ou sous forme",
    "numérique.",
    "Cordialement,",
    "Le secrétariat des cours.",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Monsieur,",
    "Nous avons bien enregistré votre demande d'inscription pour un atelier du soir (Session de printemps). Vous nous avez transmis le formulaire rempli, mais il nous faut également une copie de votre pièce d'identité. Merci de nous la faire parvenir par voie postale ou sous forme numérique.",
    "Cordialement,\nLe secrétariat des cours.",
  ]);
});

test("joins across a capitalised proper noun", () => {
  const passage = [
    "Vous souhaitez rencontrer d’autres",
    "familles ? vous souhaitez pratiquer l'italien,",
    "portugais, allemand ?",
    "Ateliers à domicile ou au foyer",
    "Valmoutiers.",
    "Renseignements au 01 04 05 07 71",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Vous souhaitez rencontrer d’autres familles ? vous souhaitez pratiquer l'italien, portugais, allemand ?",
    "Ateliers à domicile ou au foyer Valmoutiers.",
    "Renseignements au 01 04 05 07 71",
  ]);
});

test("leaves a trailing prompt fragment on its own line", () => {
  const passage = [
    "Monsieur,",
    "Suite à votre appel du 4 mai dernier, je",
    "vous adresse la brochure de nos formations.",
    "Très cordialement",
    "MARINE DUVERT Service adhérents",
    "(3) Pourquoi est-ce que Marine DUVERT écrit",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Monsieur,",
    "Suite à votre appel du 4 mai dernier, je vous adresse la brochure de nos formations.",
    "Très cordialement\nMARINE DUVERT Service adhérents\n(3) Pourquoi est-ce que Marine DUVERT écrit",
  ]);
});

test("a short line ending in a comma is a greeting only at the top of a note", () => {
  assert.deepEqual(reflowPassage("Pascal,\nnous rentrons tard, il reste du riz,\ndes œufs,\ndu pain et du fromage."), [
    "Pascal,",
    "nous rentrons tard, il reste du riz, des œufs, du pain et du fromage.",
  ]);
});

test("a last line that continues the sentence is not a prompt", () => {
  assert.deepEqual(reflowPassage("Mieux vaut prévenir ses voisins plutôt\nque de les réveiller."), [
    "Mieux vaut prévenir ses voisins plutôt que de les réveiller.",
  ]);
});

test("splits a long article on its sentence ends", () => {
  const passage = [
    "Covoiturage",
    "Le partage de trajets entre les villes moyennes",
    "progresse plus lentement que prévu. Au point que dans",
    "l'ouest du pays près de deux mille places restent vides. Ce",
    "constat ne vaut pas que pour cette région puisqu'un recul",
    "de huit pour cent aurait été observé dans plusieurs départements.",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Covoiturage",
    "Le partage de trajets entre les villes moyennes progresse plus lentement que prévu. Au point que dans l'ouest du pays près de deux mille places restent vides. Ce constat ne vaut pas que pour cette région puisqu'un recul de huit pour cent aurait été observé dans plusieurs départements.",
  ]);
});

test("honours a blank line as a hard paragraph break", () => {
  assert.deepEqual(reflowPassage("Objet : réunion\n\nNotre prochaine\nréunion aura lieu."), [
    "Objet : réunion",
    "Notre prochaine réunion aura lieu.",
  ]);
});

test("returns nothing for an empty passage", () => {
  assert.deepEqual(reflowPassage(""), []);
  assert.deepEqual(reflowPassage("   \n  \n"), []);
});

test("keeps a heading line but still wraps a heading that spans two lines", () => {
  assert.deepEqual(reflowPassage("Objet : réunion de service\nNotre prochaine réunion aura\nlieu mercredi 12 octobre."), [
    "Objet : réunion de service",
    "Notre prochaine réunion aura lieu mercredi 12 octobre.",
  ]);
  assert.deepEqual(reflowPassage("Heures d'ouverture du service\nconsulaire :\nLe service est ouvert."), [
    "Heures d'ouverture du service consulaire :",
    "Le service est ouvert.",
  ]);
});

test("a mid-sentence colon does not end the line, a heading colon does", () => {
  assert.deepEqual(
    reflowPassage("Le lien entre un tuteur et un stagiaire n'est pas un lien amical :\non ne demande pas à un tuteur d'être chaleureux."),
    ["Le lien entre un tuteur et un stagiaire n'est pas un lien amical : on ne demande pas à un tuteur d'être chaleureux."],
  );
  assert.deepEqual(reflowPassage("Horaires du service :\nLe service est ouvert les lundis."), [
    "Horaires du service :\nLe service est ouvert les lundis.",
  ]);
});

test("keeps a signature that follows an unpunctuated line", () => {
  const passage = [
    "ÉCOLE BELLEVUE",
    "Les familles peuvent venir chercher leurs enfants",
    "après les activités du midi et du soir.",
    "Tous les enfants doivent avoir quitté l'école à 18h",
    "M.Vasseur",
  ].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "ÉCOLE BELLEVUE",
    "Les familles peuvent venir chercher leurs enfants après les activités du midi et du soir.",
    "Tous les enfants doivent avoir quitté l'école à 18h\nM.Vasseur",
  ]);
});

test("a lowercase two-word tail is a wrap, not a signature", () => {
  assert.deepEqual(reflowPassage("une série de six romans inspirés des récits du\nvieux Marcel"), [
    "une série de six romans inspirés des récits du vieux Marcel",
  ]);
});

test("a short first line that stops mid-sentence is not a heading", () => {
  const passage = ["Il est midi. Je mange chez", "Luc. Je serai au bureau", "à 14 heures. On se voit à", "15 heures ou demain ?", "Bises", "Nina"].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Il est midi. Je mange chez Luc. Je serai au bureau à 14 heures. On se voit à 15 heures ou demain ?",
    "Bises\nNina",
  ]);
});

test("a sentence that ends on a full line runs on; a short one ends the paragraph", () => {
  const passage = ["Nous dînons au marché avec Hélène.", "Est-ce que tu viens avec nous ce soir ?", "Rendez-vous devant la fontaine", "dans une petite heure ?", "À tout à l'heure !", "Zoé"].join("\n");
  assert.deepEqual(reflowPassage(passage), [
    "Nous dînons au marché avec Hélène. Est-ce que tu viens avec nous ce soir ? Rendez-vous devant la fontaine dans une petite heure ?",
    "À tout à l'heure !\nZoé",
  ]);
});

test("keeps lists and mail headers line by line in one paragraph", () => {
  assert.deepEqual(reflowPassage("De : a@exemple.org\nÀ : b@exemple.fr\nObjet : Samedi\n\nTu viens samedi ?"), [
    "De : a@exemple.org\nÀ : b@exemple.fr\nObjet : Samedi",
    "Tu viens samedi ?",
  ]);
  assert.deepEqual(reflowPassage("Ouvert du lundi au jeudi.\nDe 9h à 12h et de 13h à 18h du lundi au jeudi.\nFermé le vendredi."), [
    "Ouvert du lundi au jeudi.\nDe 9h à 12h et de 13h à 18h du lundi au jeudi.\nFermé le vendredi.",
  ]);
});

test("marks a title, a list and a timetable, and leaves other text alone", () => {
  assert.deepEqual(passageBlocks("Chez Lucette\n\n- Soupes\n- Tartes salées\n\nOuvert le midi."), [
    { kind: "heading", text: "Chez Lucette" },
    { kind: "list", items: ["Soupes", "Tartes salées"] },
    { kind: "text", text: "Ouvert le midi." },
  ]);
  assert.deepEqual(passageBlocks("Radio 7\n\n8 h 15  INFORMATIONS\nLe journal du matin\n\n9 h 00  MUSIQUE"), [
    { kind: "heading", text: "Radio 7" },
    { kind: "schedule", time: "8 h 15", lines: ["INFORMATIONS", "Le journal du matin"] },
    { kind: "schedule", time: "9 h 00", lines: ["MUSIQUE"] },
  ]);
  assert.deepEqual(passageBlocks("Bonjour Paul,\n\n9 h 30 me va très bien.").map((block) => block.kind), ["text", "text"]);
});
