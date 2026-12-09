/**
 * Full conjugation tables for the dictionary, from the same `french-verbs` + LEFFF data
 * the conjugation drills use. Server-side only in practice (the LEFFF JSON is large).
 */
import { alwaysAuxEtre, getConjugation, type Tense } from "french-verbs";
import type { VerbsInfo } from "french-verbs-lefff";
import Lefff from "french-verbs-lefff/dist/conjugations.json";
import { isKnownVerb, parseInfinitive, PERSON_LABELS, usualForm } from "@/lib/conjugation/source";

export type ConjugationCell = { person: number; pronoun: string; form: string };
export type ConjugationTense = { key: string; label: string; common: boolean; cells: ConjugationCell[] };
export type ConjugationMood = "indicatif" | "subjonctif" | "conditionnel" | "impératif";
export type ConjugationTable = {
  infinitive: string;
  auxiliary: "avoir" | "être";
  pastParticiple: string;
  moods: { mood: ConjugationMood; tenses: ConjugationTense[] }[];
};

type TenseSpec = { key: string; lib: Tense; common: boolean };
const MOODS: { mood: ConjugationMood; tenses: TenseSpec[] }[] = [
  {
    mood: "indicatif",
    tenses: [
      { key: "présent", lib: "PRESENT", common: true },
      { key: "imparfait", lib: "IMPARFAIT", common: true },
      { key: "passé simple", lib: "PASSE_SIMPLE", common: false },
      { key: "futur simple", lib: "FUTUR", common: true },
      { key: "passé composé", lib: "PASSE_COMPOSE", common: true },
      { key: "plus-que-parfait", lib: "PLUS_QUE_PARFAIT", common: true },
      { key: "passé antérieur", lib: "PASSE_ANTERIEUR", common: false },
      { key: "futur antérieur", lib: "FUTUR_ANTERIEUR", common: false },
    ],
  },
  {
    mood: "subjonctif",
    tenses: [
      { key: "présent", lib: "SUBJONCTIF_PRESENT", common: true },
      { key: "imparfait", lib: "SUBJONCTIF_IMPARFAIT", common: false },
      { key: "passé", lib: "SUBJONCTIF_PASSE", common: false },
      { key: "plus-que-parfait", lib: "SUBJONCTIF_PLUS_QUE_PARFAIT", common: false },
    ],
  },
  { mood: "conditionnel", tenses: [{ key: "présent", lib: "CONDITIONNEL_PRESENT", common: true }] },
  { mood: "impératif", tenses: [{ key: "présent", lib: "IMPERATIF_PRESENT", common: false }] },
];
const ALL_PERSONS = [0, 1, 2, 3, 4, 5];
const IMPERATIVE_PERSONS = [1, 3, 4];
/** The affirmative imperative puts the reflexive pronoun after the verb: lève-toi, levons-nous, levez-vous. */
const IMPERATIVE_PRONOUNS: Record<number, string> = { 1: "toi", 3: "nous", 4: "vous" };

export function conjugationTable(infinitive: string): ConjugationTable | null {
  if (!isKnownVerb(infinitive)) return null;
  const { verb, pronominal } = parseInfinitive(infinitive);
  const etre = pronominal || alwaysAuxEtre(verb);
  // The library throws for forms a verb lacks (pouvoir has no imperative, falloir only "il"):
  // those cells are left out, and tenses or moods left empty are dropped.
  const form = (lib: Tense, person: number): string | null => {
    // The library always puts the pronoun first (te lève), which is wrong for the imperative.
    const reflexiveImperative = pronominal && lib === "IMPERATIF_PRESENT";
    try {
      const f = usualForm(verb, lib, person, getConjugation(Lefff as VerbsInfo, verb, lib, person, { aux: etre ? "ETRE" : "AVOIR", agreeGender: "M", agreeNumber: etre && person >= 3 ? "P" : "S" }, pronominal && !reflexiveImperative, undefined, undefined, "Act"));
      return reflexiveImperative ? `${f}-${IMPERATIVE_PRONOUNS[person]}` : f;
    } catch {
      return null;
    }
  };
  const compound = ALL_PERSONS.map((person) => form("PASSE_COMPOSE", person)).find((f) => f !== null) ?? "";
  return {
    infinitive,
    auxiliary: etre ? "être" : "avoir",
    pastParticiple: compound.split(" ").at(-1) ?? "",
    moods: MOODS.map(({ mood, tenses }) => ({
      mood,
      tenses: tenses
        .map(({ key, lib, common }) => ({
          key,
          label: key,
          common,
          cells: (mood === "impératif" ? IMPERATIVE_PERSONS : ALL_PERSONS).flatMap((person) => {
            const f = form(lib, person);
            return f === null ? [] : [{ person, pronoun: mood === "impératif" ? "" : PERSON_LABELS[person], form: f }];
          }),
        }))
        .filter((t) => t.cells.length > 0),
    })).filter((m) => m.tenses.length > 0),
  };
}

export { findForm } from "./conjugation-find";
