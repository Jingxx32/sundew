/**
 * Pure TCF leveled-vocabulary curation logic. No DB or I/O imports so unit tests
 * and the offline builder script can share the exact same rules.
 */
import type { CefrLevel } from "@/lib/cefr";
import { extractWords } from "@/lib/dictionary/bank-words";
import type { DictAiExtras, DictPos, DictSense } from "@/lib/dictionary/types";
import { readWord, wordsInOrder, type Reading } from "./word-context";

export const DECK_PACK_SIZE = 20;

const LEVEL_ORDER: readonly CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** Learnable content & high-value structural POS kept in leveled decks. */
export const LEARNABLE_POS = new Set<DictPos>([
  "noun",
  "verb",
  "adj",
  "adv",
  "prep",
  "conj",
  "phrase",
  "prep_phrase",
]);

/** Closed-class POS that should never be credited as a content-word homograph. */
const CLOSED_CLASS_POS = new Set<DictPos>([
  "article",
  "pron",
  "det",
  "contraction",
  "particle",
  "num",
]);

/**
 * Ultra-high-frequency closed-class tokens (articles, pronouns, determiners,
 * basic prepositions/conjunctions, auxiliaries) whose surface form frequently
 * collides with rare noun/adj/verb homographs in Wiktionary (e.g. "est" → east,
 * "la" → musical note A, "nous" → divine reason, "dans" → dan, "mais" → mai,
 * "comme" → commer, "plus" → pleuvoir past participle plural).
 */
const FUNCTION_COLLISION_FORMS = new Set([
  // articles / contractions / determiners
  "le", "la", "les", "un", "une", "des", "du", "au", "aux",
  "ce", "cet", "cette", "ces", "mon", "ma", "mes", "ton", "ta", "tes",
  "son", "sa", "ses", "notre", "nos", "votre", "vos", "leur", "leurs",
  "quel", "quelle", "quels", "quelles", "chaque", "quelque", "quelques",
  "tout", "tous", "toute", "toutes", "aucun", "aucune", "même", "mêmes",
  // pronouns
  "je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles",
  "me", "te", "se", "lui", "eux", "moi", "toi", "soi", "en", "y",
  "qui", "que", "quoi", "dont", "où", "lequel", "laquelle", "lesquels", "lesquelles",
  "celui", "celle", "ceux", "celles", "ceci", "cela", "ça", "rien", "personne",
  // ultra-basic prepositions / conjunctions / negation
  "de", "à", "dans", "sur", "sous", "avec", "sans", "pour", "par", "chez",
  "vers", "entre", "contre", "devant", "derrière", "après", "avant", "depuis", "pendant",
  "et", "ou", "mais", "donc", "or", "ni", "car", "si", "comme", "quand", "lorsque",
  "ne", "pas", "plus", "très", "bien", "aussi", "non", "oui",
  // forms of être, avoir and aller that are also rare nouns or forms of other verbs ("va" → vader)
  "suis", "es", "est", "sont", "sera", "étant", "soit", "ayant", "ai", "as", "a", "ont", "aura", "vas", "va",
]);

/**
 * High-frequency verbs whose conjugated forms should be allowed even if they
 * overlap with a short token (e.g. "est" → être, "a" → avoir, "fait" → faire).
 */
const CORE_AUX_VERBS = new Set(["être", "avoir", "faire", "aller", "pouvoir", "devoir", "vouloir", "savoir", "dire", "venir", "voir", "prendre"]);

/** A noun reading seen in less than this share of a form's clear contexts is a misread verb ("il donne"). */
const MIN_NOUN_SHARE = 0.1;

/**
 * Standard TCF exam boilerplate instructions that repeat across 1,500+ questions
 * and artificially inflate words like "sonore", "document", "choisir", "bonne", "réponse".
 */
const BOILERPLATE_PATTERNS: RegExp[] = [
  /écoutez\s+(?:le\s+document|l'extrait)\s+sonore(?:\s+et\s+la\s+question)?\.?/gi,
  /écoutez\s+les\s+(?:4|quatre)\s+propositions\.?/gi,
  /choisissez\s+la\s+bonne\s+(?:réponse|proposition)\.?/gi,
  /lisez\s+(?:le\s+document|le\s+texte)(?:\s+et\s+répondez\s+à\s+la\s+question)?\.?/gi,
  /regardez\s+l'image(?:\s+et\s+écoutez\s+les\s+(?:4|quatre)\s+propositions)?\.?/gi,
  /vous\s+allez\s+entendre\s+(?:un\s+document|un\s+extrait)\s+sonore\.?/gi,
  /répondez\s+à\s+la\s+question\.?/gi,
];

/** Remove TCF boilerplate instructions so frequency counts reflect actual exam content. */
export function stripTcfBoilerplate(text: string): string {
  let out = text;
  for (const re of BOILERPLATE_PATTERNS) {
    out = out.replace(re, " ");
  }
  return out;
}

const ARCHAIC_OR_OBSCURE_TAGS = new Set([
  "archaic",
  "obsolete",
  "historical",
  "dated",
  "rare",
  "dialectal",
  "regional",
  "slang",
  "vulgar",
  "pejorative",
  "literary",
  "heraldry",
  "law",
  "philosophy",
  "mathematics",
  "music",
]);

/** True when every Wiktionary sense is archaic/obsolete/obscure (not useful for TCF learners). */
export function hasUsableSense(senses: DictSense[]): boolean {
  if (senses.length === 0) return false;
  return senses.some((s) => {
    const gloss = s.gloss.trim();
    if (!gloss) return false;
    // Skip Wiktionary meta-glosses like "The name of the Latin script letter..."
    if (/^the name of the latin script letter/i.test(gloss)) return false;
    if (/^plural of\b|^feminine of\b|^masculine of\b|^alternative (form|spelling) of\b/i.test(gloss)) return false;
    const tags = s.tags.map((t) => t.toLowerCase());
    if (tags.some((t) => t === "archaic" || t === "obsolete" || t === "historical")) return false;
    return true;
  });
}

/** Prefer primary POS when a lemma has multiple dictionary entries. */
const POS_PRIORITY: Record<string, number> = {
  verb: 1,
  noun: 2,
  adj: 3,
  adv: 4,
  prep: 5,
  conj: 6,
  phrase: 7,
  prep_phrase: 8,
};

export type CurationQuestion = {
  id: string;
  skill: "listening" | "reading";
  level: CefrLevel;
  texts: string[];
};

export type CurationEntry = {
  id: string;
  lemma: string;
  pos: DictPos;
  etymology: number;
  gender: string | null;
  senses: DictSense[];
  aiExtras: DictAiExtras | null;
};

export type CurationForm = {
  form: string;
  entryId: string;
  description: string;
};

export type CuratedDeckItem = {
  entryId: string;
  lemma: string;
  pos: DictPos;
  level: CefrLevel;
  rank: number;
  packNumber: number;
  listeningCount: number;
  readingCount: number;
  totalCount: number;
};

/**
 * Spreads verbs evenly over the list; verbs and other words each keep their order. By frequency
 * alone verbs crowd the start of a level, and each one also brings its conjugation to learn.
 */
export function spreadVerbs<T>(items: T[], isVerb: (item: T) => boolean): T[] {
  const verbs = items.filter(isVerb);
  const others = items.filter((item) => !isVerb(item));
  const result: T[] = [];
  let placed = 0;
  for (let i = 0; i < items.length; i++) {
    // The next verb is due once the list has caught up with the verbs' overall share.
    const verbDue = placed < verbs.length && (placed + 0.5) * items.length <= (i + 1) * verbs.length;
    result.push(verbDue ? verbs[placed++] : others[i - placed]);
  }
  return result;
}

/**
 * Curates clean A1–C2 leveled decks from unique TCF Reading + Listening questions
 * and the shared Wiktionary dictionary.
 */
export function curateLeveledDecks(
  questions: CurationQuestion[],
  entries: CurationEntry[],
  forms: CurationForm[],
): CuratedDeckItem[] {
  const entryById = new Map(entries.map((e) => [e.id, e]));

  // Map surface form -> all candidate entryIds, and track which forms belong to closed-class POS.
  const closedClassForms = new Set<string>(FUNCTION_COLLISION_FORMS);
  const formToEntries = new Map<string, Set<string>>();

  const addMapping = (form: string, entryId: string) => {
    let set = formToEntries.get(form);
    if (!set) {
      set = new Set();
      formToEntries.set(form, set);
    }
    set.add(entryId);
  };

  for (const e of entries) {
    if (CLOSED_CLASS_POS.has(e.pos)) {
      closedClassForms.add(e.lemma);
    }
    if (LEARNABLE_POS.has(e.pos) && hasUsableSense(e.senses)) {
      addMapping(e.lemma, e.id);
    }
  }

  for (const f of forms) {
    const entry = entryById.get(f.entryId);
    if (!entry) continue;
    if (CLOSED_CLASS_POS.has(entry.pos)) {
      closedClassForms.add(f.form);
      continue;
    }
    if (!LEARNABLE_POS.has(entry.pos) || !hasUsableSense(entry.senses)) continue;
    addMapping(f.form, f.entryId);
  }

  const candidates = (form: string) => [...(formToEntries.get(form) ?? [])].map((id) => entryById.get(id)!);
  const isOneWord = (e: CurationEntry) => !/[ ']/.test(e.lemma);

  const adjectiveForms = new Set(entries.filter((e) => e.pos === "adj").map((e) => e.lemma));
  const inflectedAdjectives = new Set<string>();
  /** Past participle → the verbs it comes from. */
  const participles = new Map<string, string[]>();
  const presentParticiples = new Set<string>();
  for (const f of forms) {
    const entry = entryById.get(f.entryId);
    if (entry?.pos === "adj") {
      adjectiveForms.add(f.form);
      if (f.form !== entry.lemma) inflectedAdjectives.add(f.form);
    } else if (entry?.pos === "verb" && f.description.includes("present participle")) {
      presentParticiples.add(f.form);
    } else if (entry?.pos === "verb" && f.description.includes("participle")) {
      participles.set(f.form, [...(participles.get(f.form) ?? []), entry.id]);
    }
  }
  // The dictionary gives a verb only its masculine participle, so "partie" and "volées" look like
  // nouns alone. Add the verb to the feminine and plural forms that are also nouns.
  for (const form of [...formToEntries.keys()]) {
    const verbs = participles.has(form) ? undefined : [/s$/, /e$/, /es$/].map((end) => end.test(form) && participles.get(form.replace(end, ""))).find(Boolean);
    if (!verbs || !candidates(form).some((e) => e.pos === "noun")) continue;
    participles.set(form, verbs);
    for (const id of verbs) if (hasUsableSense(entryById.get(id)!.senses)) addMapping(form, id);
  }
  const nounForms = new Set(
    [...formToEntries.keys()].filter((form) => !closedClassForms.has(form) && candidates(form).every((e) => e.pos === "noun")),
  );
  const formKinds = {
    isNoun: (w: string) => nounForms.has(w),
    isAdjective: (w: string) => adjectiveForms.has(w),
    isParticiple: (w: string) => participles.has(w),
  };

  // First pass: how each form is used in each question, and in how many questions overall.
  type Usage = Record<Reading, number> & { questions: number };
  const usage = new Map<string, Usage>();
  const usageOf = (form: string): Usage =>
    usage.get(form) ?? { noun: 0, adj: 0, verb: 0, participle: 0, "after-noun": 0, questions: 0 };
  const readQuestions = questions.map((q) => {
    const cleaned = q.texts.map(stripTcfBoilerplate).join("\n");
    const inOrder = wordsInOrder(cleaned);
    const readings = new Map<string, Set<Reading>>();
    inOrder.forEach((word, i) => {
      const seen = readings.get(word) ?? new Set<Reading>();
      const reading = readWord(inOrder, i, formKinds);
      if (reading) seen.add(reading);
      readings.set(word, seen);
    });
    for (const [word, seen] of readings) {
      const total = usageOf(word);
      total.questions++;
      for (const reading of seen) total[reading]++;
      usage.set(word, total);
    }
    return { q, tokens: extractWords(cleaned), readings };
  });

  // Verbs the exam really uses: seen in a form no other word has, or mostly used as a verb.
  // Others only share a spelling with a common word ("monder" with "monde").
  const usedVerbs = new Set(entries.filter((e) => e.pos === "verb" && CORE_AUX_VERBS.has(e.lemma)).map((e) => e.id));
  for (const [form, { noun, adj, verb }] of usage) {
    const list = candidates(form);
    const verbs = list.filter((e) => e.pos === "verb" && isOneWord(e));
    const isShared = closedClassForms.has(form) || list.some((e) => e.pos !== "verb");
    if (verbs.length === 1 && (!isShared || verb > noun + adj)) usedVerbs.add(verbs[0].id);
  }

  const isMostlyNoun = ({ noun, adj, "after-noun": afterNoun }: Usage) => noun >= 5 && noun >= 3 * (adj + afterNoun);

  /** The entries a form stands for in one question. */
  const resolveForm = (form: string, valid: CurationEntry[], readings: Set<Reading>): CurationEntry[] => {
    const total = usageOf(form);
    let nouns = valid.filter((e) => e.pos === "noun");
    let adjectives = valid.filter((e) => e.pos === "adj");
    const others = valid.filter((e) => e.pos !== "noun" && e.pos !== "adj" && e.pos !== "verb");

    // Several verbs can share a form. Narrow them down while any are left: one-word verbs, not idioms
    // (s'en être); être, not aller ("été"); core verbs; verbs the exam uses ("faut" → falloir, not faillir).
    let verbs = valid.filter((e) => e.pos === "verb");
    for (const isBetter of [
      isOneWord,
      (e: CurationEntry) => e.lemma === "être",
      (e: CurationEntry) => CORE_AUX_VERBS.has(e.lemma),
      (e: CurationEntry) => usedVerbs.has(e.id),
    ]) {
      if (verbs.some(isBetter)) verbs = verbs.filter(isBetter);
    }

    // "important" and "restaurant" are their own words, not importer and restaurer.
    if (presentParticiples.has(form) && nouns.length + adjectives.length > 0) verbs = [];

    // "cours" is the noun cours, not the plural of cour.
    if (nouns.some((e) => e.lemma === form)) nouns = nouns.filter((e) => e.lemma === form);
    // An adjective's feminine or plural beats a noun made from it ("bonne" → bon), unless the exam
    // mostly uses the noun ("à l'issue de"). Participles are settled below ("partie").
    if (adjectives.some((e) => e.lemma !== form) && !participles.has(form)) {
      if (!isMostlyNoun(total)) nouns = nouns.filter((e) => !inflectedAdjectives.has(e.lemma));
      else if (nouns.length > 0) adjectives = [];
    }
    // A form that is usually an adverb or conjunction is seldom the noun ("comment").
    if (others.length > 0 && total.noun < total.questions / 2) nouns = [];

    const used = verbs.filter((e) => usedVerbs.has(e.id));
    if (nouns.length + adjectives.length + others.length === 0) return verbs;
    if (used.length === 0) return [...nouns, ...adjectives, ...others];
    if (nouns.length + adjectives.length === 0) return [...used, ...others];
    if (used.some((e) => e.lemma === form)) return [...used, ...others];

    const isParticiple = participles.has(form);
    // A participle used as an adjective is still the verb ("trouvé" → trouver).
    if (isParticiple) adjectives = [];
    const nominal = total.noun + total.adj;
    const verbal = total.verb + total.participle;
    let asVerb = readings.has("verb") || readings.has("participle") || (isParticiple && readings.has("after-noun"));
    let asNominal = (readings.has("noun") || readings.has("adj")) && nominal >= MIN_NOUN_SHARE * (nominal + verbal);
    if (!asVerb && !asNominal) {
      asNominal = isParticiple ? nominal > 3 * verbal : nominal >= verbal;
      asVerb = !asNominal;
    }
    const nominals = asNominal ? [...nouns, ...adjectives] : [];
    return [...(asVerb || nominals.length === 0 ? used : []), ...nominals, ...others];
  };

  // Count per entryId across unique questions, split by skill and lowest level.
  type Stats = { firstLevel: CefrLevel; listening: number; reading: number; exactHits: number };
  const stats = new Map<string, Stats>();

  const credit = (entryId: string, skill: "listening" | "reading", level: CefrLevel, exact: boolean) => {
    const prev = stats.get(entryId);
    const firstLevel =
      prev && LEVEL_ORDER.indexOf(prev.firstLevel) <= LEVEL_ORDER.indexOf(level)
        ? prev.firstLevel
        : level;
    stats.set(entryId, {
      firstLevel,
      listening: (prev?.listening ?? 0) + (skill === "listening" ? 1 : 0),
      reading: (prev?.reading ?? 0) + (skill === "reading" ? 1 : 0),
      exactHits: (prev?.exactHits ?? 0) + (exact ? 1 : 0),
    });
  };

  for (const { q, tokens, readings } of readQuestions) {
    const hitEntries = new Map<string, boolean>(); // entryId -> exact lemma match

    for (const token of tokens) {
      if (token.length < 2) continue;

      const isClosedCollision = closedClassForms.has(token);

      // Filter candidates for this token:
      // 1. If token is a closed-class collision form (e.g. "est", "la", "nous", "dans", "mais", "plus", "comme"),
      //    only allow core auxiliary verbs (e.g. "est" → être) or exact-lemma prep/conj/adv (not rare noun/adj/verb homographs!).
      const valid: CurationEntry[] = [];
      for (const e of candidates(token)) {
        if (isClosedCollision) {
          const allowAux = e.pos === "verb" && CORE_AUX_VERBS.has(e.lemma);
          const allowExactStruct = (e.pos === "prep" || e.pos === "conj" || e.pos === "adv") && e.lemma === token;
          if (!allowAux && !allowExactStruct) continue;
        }
        // Skip short (< 3 chars) non-verb words unless they are high-value adverbs/preps
        if (e.lemma.length < 3 && e.pos !== "verb") continue;
        valid.push(e);
      }

      if (valid.length === 0) continue;

      for (const e of resolveForm(token, valid, readings.get(token) ?? new Set())) {
        const exact = token === e.lemma;
        hitEntries.set(e.id, (hitEntries.get(e.id) ?? false) || exact);
      }
    }

    for (const [entryId, exact] of hitEntries) {
      credit(entryId, q.skill, q.level, exact);
    }
  }

  // Deduplicate by lemma: keep the single best dictionary entry per lemma across the deck.
  const bestByLemma = new Map<string, { entry: CurationEntry; stat: Stats }>();
  for (const [entryId, stat] of stats) {
    const entry = entryById.get(entryId)!;
    // Skip ultra-basic 2-3 letter closed-class function words even as prep/conj/adv
    // (learners already know "et", "ou", "de", "à", "un", "le", "pas", "non", "oui", "très", "plus", "bien"?)
    // Keep meaningful A1 adverbs/conjunctions/prepositions like "beaucoup", "toujours", "souvent", "jamais", "pendant", "depuis", "parce que".
    if (FUNCTION_COLLISION_FORMS.has(entry.lemma) && !CORE_AUX_VERBS.has(entry.lemma)) {
      continue;
    }

    const total = stat.listening + stat.reading;
    if (total <= 0) continue;

    const existing = bestByLemma.get(entry.lemma);
    if (!existing) {
      bestByLemma.set(entry.lemma, { entry, stat });
      continue;
    }

    // A noun and an adjective with the same spelling: the one the exam clearly uses ("la fin", "un jeune homme").
    const spelling = usageOf(entry.lemma);
    const isMostlyAdjective = spelling.adj >= 5 && spelling.adj >= 3 * spelling.noun;
    const clearPos = isMostlyNoun(spelling) ? "noun" : isMostlyAdjective ? "adj" : null;
    if (clearPos && [entry.pos, existing.entry.pos].sort().join() === "adj,noun") {
      if (entry.pos === clearPos) bestByLemma.set(entry.lemma, { entry, stat });
      continue;
    }

    const existingTotal = existing.stat.listening + existing.stat.reading;
    const score = (e: CurationEntry, s: Stats, t: number) =>
      (e.aiExtras ? 1000 : 0) +
      t * 10 +
      s.exactHits * 2 -
      (POS_PRIORITY[e.pos] ?? 20) * 5;

    // On a tie, Wiktionary's first etymology: usually the common word ("livre" book before pound).
    const diff = score(entry, stat, total) - score(existing.entry, existing.stat, existingTotal);
    if (diff > 0 || (diff === 0 && entry.etymology < existing.entry.etymology)) {
      bestByLemma.set(entry.lemma, { entry, stat });
    }
  }

  // Group by level, sort by frequency descending (tie-break: has aiExtras, then lemma asc), spread the verbs,
  // then assign rank & packNumber.
  const byLevel = new Map<CefrLevel, { entry: CurationEntry; stat: Stats }[]>();
  for (const level of LEVEL_ORDER) byLevel.set(level, []);
  for (const item of bestByLemma.values()) {
    byLevel.get(item.stat.firstLevel)!.push(item);
  }

  const result: CuratedDeckItem[] = [];
  for (const level of LEVEL_ORDER) {
    const items = byLevel.get(level)!;
    items.sort((a, b) => {
      const totalDiff = b.stat.listening + b.stat.reading - (a.stat.listening + a.stat.reading);
      if (totalDiff !== 0) return totalDiff;
      const aiDiff = (b.entry.aiExtras ? 1 : 0) - (a.entry.aiExtras ? 1 : 0);
      if (aiDiff !== 0) return aiDiff;
      return a.entry.lemma.localeCompare(b.entry.lemma, "fr");
    });

    spreadVerbs(items, ({ entry }) => entry.pos === "verb").forEach(({ entry, stat }, idx) => {
      const rank = idx + 1;
      result.push({
        entryId: entry.id,
        lemma: entry.lemma,
        pos: entry.pos,
        level,
        rank,
        packNumber: Math.floor(idx / DECK_PACK_SIZE) + 1,
        listeningCount: stat.listening,
        readingCount: stat.reading,
        totalCount: stat.listening + stat.reading,
      });
    });
  }

  return result;
}

/** Pick the cleanest primary + secondary English glosses for a deck flashcard. */
export function pickCardGlosses(
  senses: DictSense[],
  aiExtras: DictAiExtras | null,
): { primary: string; secondary: string[] } {
  const orderedIndices =
    aiExtras?.senseOrder && aiExtras.senseOrder.length > 0
      ? aiExtras.senseOrder.filter((i) => i >= 0 && i < senses.length)
      : senses.map((_, i) => i);

  const clean: string[] = [];
  const fallback: string[] = [];

  for (const i of orderedIndices) {
    const s = senses[i];
    if (!s) continue;
    const gloss = s.gloss.trim();
    if (!gloss) continue;
    if (/^the name of the latin script letter/i.test(gloss)) continue;
    const tags = s.tags.map((t) => t.toLowerCase());
    const isObscure = tags.some((t) => ARCHAIC_OR_OBSCURE_TAGS.has(t));
    if (isObscure) {
      fallback.push(gloss);
    } else {
      clean.push(gloss);
    }
  }

  const list = clean.length > 0 ? clean : fallback;
  return {
    primary: list[0] ?? "",
    secondary: list.slice(1, 3),
  };
}
