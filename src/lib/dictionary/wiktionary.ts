/**
 * Turns one kaikki.org (Wiktextract, English Wiktionary) French record into a
 * dictionary entry and the forms that point at it. Pure: no I/O.
 */
import { DICT_POS, type DictAudio, type DictExample, type DictPos, type DictSense } from "./types";

export type EntryDraft = {
  lemma: string;
  pos: DictPos;
  etymology: number;
  gender: string | null;
  ipa: string | null;
  audio: DictAudio[];
  senses: DictSense[];
  synonyms: string[];
  derived: string[];
  /** The Wiktionary headword was capitalised (Français); used to order case-merged homographs. */
  fromCapitalized: boolean;
};
export type FormDraft = { form: string; lemma: string; pos: DictPos; description: string };
export type ParsedRecord = { entry: EntryDraft | null; forms: FormDraft[] };

/** Lowercase, NFC, straight apostrophes. The one normalisation every dictionary key uses. */
export const normWord = (s: string): string => s.replace(/[’‘]/g, "'").normalize("NFC").toLowerCase().trim();

const POS_SET = new Set<string>(DICT_POS);
const GENDERS = new Set(["m", "f", "mf", "m-p", "f-p", "mf-p", "mfbysense"]);
const DROP_SENSE_TAGS = ["obsolete", "archaic"];
const NO_EXAMPLE_TAGS = ["vulgar", "slang"];
const META_FORM_TAGS = ["table-tags", "inflection-template", "multiword-construction"];
const MAX_AUDIO = 3;

type RawExample = { text?: string; english?: string; translation?: string; type?: string };
type RawSense = {
  glosses?: string[];
  tags?: string[];
  examples?: RawExample[];
  synonyms?: { word?: string }[];
  form_of?: { word?: string }[];
  alt_of?: unknown[];
};
type RawRecord = {
  word?: string;
  pos?: string;
  lang_code?: string;
  etymology_number?: number;
  head_templates?: { args?: Record<string, string> }[];
  sounds?: { ipa?: string; audio?: string; mp3_url?: string; tags?: string[]; note?: string }[];
  senses?: RawSense[];
  forms?: { form?: string; tags?: string[] }[];
  synonyms?: { word?: string }[];
  derived?: { word?: string }[];
};

const words = (list: { word?: string }[] | undefined): string[] =>
  (list ?? []).map((x) => x.word).filter((w): w is string => typeof w === "string" && w.length > 0);
const unique = <T>(xs: T[]): T[] => [...new Set(xs)];

export function parseWiktionaryRecord(raw: unknown): ParsedRecord | null {
  const r = raw as RawRecord;
  if (!r || r.lang_code !== "fr" || typeof r.word !== "string" || !r.pos || !POS_SET.has(r.pos)) return null;
  if (!/\p{L}/u.test(r.word)) return null;
  const pos = r.pos as DictPos;
  const lemma = normWord(r.word);
  const senses = r.senses ?? [];

  const forms: FormDraft[] = [];
  for (const s of senses) {
    const target = s.form_of?.[0]?.word;
    if (target) forms.push({ form: lemma, lemma: normWord(target), pos, description: s.glosses?.at(-1) ?? "form" });
  }

  // alt_of senses are kept only for contractions (aux, du, qu'ils); abbreviations and
  // spelling variants ("de" = abbreviation of dame) would otherwise steal common words.
  const realSenses = senses.filter((s) => !s.form_of && s.glosses?.length && (!s.alt_of || (s.tags ?? []).includes("contraction")));
  const current = realSenses.filter((s) => !(s.tags ?? []).some((t) => DROP_SENSE_TAGS.includes(t)));
  const kept = current.length > 0 ? current : realSenses;
  if (kept.length === 0) return forms.length > 0 ? { entry: null, forms } : null;

  const headGender = r.head_templates?.[0]?.args?.["1"];
  const entry: EntryDraft = {
    lemma,
    pos,
    etymology: r.etymology_number ?? 0,
    gender: headGender && GENDERS.has(headGender) ? headGender : null,
    ipa: r.sounds?.find((s) => s.ipa)?.ipa ?? null,
    audio: (r.sounds ?? [])
      .filter((s) => s.mp3_url && s.audio)
      .slice(0, MAX_AUDIO)
      .map((s) => ({ url: s.mp3_url!, file: s.audio!, region: s.tags?.length ? s.tags.join(", ") : (s.note ?? null) })),
    senses: kept.map((s) => toSense(s)),
    synonyms: unique([...words(r.synonyms), ...kept.flatMap((s) => words(s.synonyms))]),
    derived: unique(words(r.derived)),
    fromCapitalized: r.word !== r.word.toLowerCase(),
  };

  forms.push({ form: lemma, lemma, pos, description: "dictionary form" });
  const seen = new Set<string>([`${lemma}|dictionary form`]);
  for (const f of r.forms ?? []) {
    const tags = f.tags ?? [];
    if (!f.form || tags.some((t) => META_FORM_TAGS.includes(t)) || f.form.includes(" + ")) continue;
    const form = normWord(f.form);
    const description = describeFormTags(tags) || "form";
    const key = `${form}|${description}`;
    if (seen.has(key)) continue;
    seen.add(key);
    forms.push({ form, lemma, pos, description });
  }
  return { entry, forms };
}

/**
 * Records that normalise to the same lemma/POS/etymology (`Français` and `français`)
 * become one entry: the first record's fields, with the others' senses, synonyms,
 * derived terms and audio appended.
 */
export function mergeDuplicateEntries(entries: EntryDraft[]): EntryDraft[] {
  const byKey = new Map<string, EntryDraft>();
  const lowercaseFirst = [...entries].sort((a, b) => Number(a.fromCapitalized) - Number(b.fromCapitalized));
  for (const e of lowercaseFirst) {
    const key = `${e.lemma}|${e.pos}|${e.etymology}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...e });
      continue;
    }
    byKey.set(key, {
      ...prev,
      gender: prev.gender ?? e.gender,
      ipa: prev.ipa ?? e.ipa,
      audio: [...prev.audio, ...e.audio.filter((a) => !prev.audio.some((p) => p.url === a.url))].slice(0, MAX_AUDIO),
      senses: [...prev.senses, ...e.senses],
      synonyms: unique([...prev.synonyms, ...e.synonyms]),
      derived: unique([...prev.derived, ...e.derived]),
    });
  }
  return [...byKey.values()];
}

function toSense(s: RawSense): DictSense {
  const tags = s.tags ?? [];
  const examples: DictExample[] = tags.some((t) => NO_EXAMPLE_TAGS.includes(t))
    ? []
    : (s.examples ?? [])
        .filter((e) => e.type !== "quotation" && e.text)
        .map((e) => ({ fr: e.text!, en: e.english ?? e.translation ?? null }));
  return { gloss: s.glosses!.at(-1)!, tags, examples, synonyms: words(s.synonyms) };
}

const TENSE_MOOD = ["present", "imperfect", "past", "historic", "future", "conditional", "perfect", "pluperfect", "anterior", "indicative", "subjunctive", "imperative", "infinitive", "participle", "gerund"];
const PERSONS: Record<string, string> = { "first-person": "1st", "second-person": "2nd", "third-person": "3rd" };
const NUMBER_GENDER = ["singular", "plural", "masculine", "feminine"];

/** ["first-person","imperfect","indicative","singular"] → "imperfect indicative · 1st person singular". */
export function describeFormTags(tags: string[]): string {
  const verbal = TENSE_MOOD.filter((t) => tags.includes(t)).join(" ");
  const persons = Object.keys(PERSONS).filter((t) => tags.includes(t)).map((t) => PERSONS[t]);
  const rest = [persons.length ? `${persons.join("/")} person` : "", ...NUMBER_GENDER.filter((t) => tags.includes(t))]
    .filter(Boolean)
    .join(" ");
  return [verbal, rest].filter(Boolean).join(" · ");
}
