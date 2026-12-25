import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchSpeakingTasks, pickFreeSpeakingSets, setSignature, speakingMatchText } from "./import-plan";

describe("speakingMatchText & matchSpeakingTasks", () => {
  it("matches reworded Tâche 2 duplicates while keeping distinct topics separate", () => {
    const existing = [
      {
        id: "row-vancouver",
        tache: 2 as const,
        matchText: speakingMatchText(
          2,
          "Je suis votre voisin(e). Vous venez de vous installer à Vancouver. Vous cherchez où faire vos courses. Vous me posez des questions sur les magasins du quartier (types de commerces, lieux, services, etc.).",
        ),
      },
      {
        id: "row-dessin",
        tache: 2 as const,
        matchText: speakingMatchText(
          2,
          "Je suis votre ami(e). Je prends des cours de dessin. Vous êtes intéressé(e) et vous me posez des questions pour avoir des informations (les tarifs, l’école, les professeurs, les horaires, etc.).",
        ),
      },
    ];

    const incoming = [
      {
        key: "t2-0",
        tache: 2 as const,
        matchText: speakingMatchText(
          2,
          "Je suis votre voisin(e). Vous venez de vous installer à Vancouver. Vous voulez savoir où faire vos courses. Vous me posez des questions sur les possibilités (commerces, produits, prix, etc.).",
        ),
      },
      {
        key: "t2-1",
        tache: 2 as const,
        matchText: speakingMatchText(
          2,
          "Je suis votre ami(e). Je prends des cours de pâtisserie depuis quelques mois. Vous êtes intéressé(e). Vous me posez des questions sur ces cours (lieu, prix, types de gâteaux, etc.).",
        ),
      },
    ];

    const plan = matchSpeakingTasks(existing, incoming);
    assert.equal(plan.get("t2-0"), "row-vancouver");
    assert.equal(plan.get("t2-1"), null);
  });

  it("does not merge distinct Tâche 3 prompts that only share closing boilerplate", () => {
    const existing = [
      {
        id: "row-internet",
        tache: 3 as const,
        matchText: speakingMatchText(3, "De nos jours, on ne peut plus vivre sans Internet. Qu’en pensez-vous ?"),
      },
      {
        id: "row-jeune",
        tache: 3 as const,
        matchText: speakingMatchText(3, "De nos jours, tout le monde veut rester jeune. Qu’en pensez-vous ?"),
      },
    ];

    const incoming = [
      {
        key: "t3-same",
        tache: 3 as const,
        matchText: speakingMatchText(3, "De nos jours, on ne peut plus vivre sans Internet. Êtes-vous d’accord avec cette affirmation ? Pourquoi ?"),
      },
      {
        key: "t3-phone",
        tache: 3 as const,
        matchText: speakingMatchText(3, "De nos jours, on ne peut plus vivre sans téléphone portable. Qu’en pensez-vous ?"),
      },
      {
        key: "t3-beau",
        tache: 3 as const,
        matchText: speakingMatchText(3, "De nos jours, tout le monde veut être beau. Qu’en pensez-vous ?"),
      },
    ];

    const plan = matchSpeakingTasks(existing, incoming);
    assert.equal(plan.get("t3-same"), "row-internet");
    assert.equal(plan.get("t3-phone"), null);
    assert.equal(plan.get("t3-beau"), null);
  });

  it("keeps the question when it comes after a stripped phrase", () => {
    const plan = matchSpeakingTasks(
      [{ id: "row-chess", tache: 3, matchText: speakingMatchText(3, "Selon vous, pourquoi les échecs plaisent-ils aux enfants ?") }],
      [{ key: "t3-tea", tache: 3, matchText: speakingMatchText(3, "Selon vous, pourquoi le thé se vend-il mieux en hiver ?") }],
    );
    assert.equal(plan.get("t3-tea"), null);
  });

  it("computes order-insensitive setSignature and picks 2 newest free sets from distinct months", () => {
    assert.equal(setSignature(["b", "a"], ["d", "c"]), setSignature(["a", "b"], ["c", "d"]));
    assert.deepEqual(
      pickFreeSpeakingSets([
        { key: "s1", month: "2026-12" },
        { key: "s2", month: "2026-12" },
        { key: "s3", month: "2026-11" },
        { key: "s4", month: "2026-10" },
      ]),
      ["s1", "s3"],
    );
  });
});
