/**
 * Pure TCF leveled-vocabulary curation logic. No DB or I/O imports so unit tests
 * and the offline builder script can share the exact same rules.
 */
import type { CefrLevel } from "@/lib/cefr";
import { extractWords } from "@/lib/dictionary/bank-words";
import type { DictAiExtras, DictPos, DictSense } from "@/lib/dictionary/types";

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
]);

/**
 * High-frequency verbs whose conjugated forms should be allowed even if they
 * overlap with a short token (e.g. "est" → être, "a" → avoir, "fait" → faire).
 */
const CORE_AUX_VERBS = new Set(["être", "avoir", "faire", "aller", "pouvoir", "devoir", "vouloir", "savoir", "dire", "venir", "voir", "prendre"]);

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

  // Track inflected forms of verbs and adjectives so participle/feminine homographs
  // (e.g. "bonne" noun = maid from "bon" adj; "fait" adj/noun from "faire" verb) don't steal counts.
  const verbInflectedForms = new Set<string>();
  const adjAndVerbForms = new Set<string>();
  for (const f of forms) {
    const entry = entryById.get(f.entryId);
    if (!entry) continue;
    if (entry.pos === "verb" && f.form !== entry.lemma) {
      verbInflectedForms.add(f.form);
      adjAndVerbForms.add(f.form);
    } else if (entry.pos === "adj" && f.form !== entry.lemma) {
      adjAndVerbForms.add(f.form);
    }
  }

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

  for (const q of questions) {
    const cleaned = q.texts.map(stripTcfBoilerplate).join("\n");
    const tokens = extractWords(cleaned);
    const hitEntries = new Map<string, boolean>(); // entryId -> exact lemma match

    for (const token of tokens) {
      if (token.length < 2) continue;

      const candidates = formToEntries.get(token);
      if (!candidates || candidates.size === 0) continue;

      const isClosedCollision = closedClassForms.has(token);

      // Filter candidates for this token:
      // 1. If token is a closed-class collision form (e.g. "est", "la", "nous", "dans", "mais", "plus", "comme"),
      //    only allow core auxiliary verbs (e.g. "est" → être) or exact-lemma prep/conj/adv (not rare noun/adj/verb homographs!).
      const valid: CurationEntry[] = [];
      for (const id of candidates) {
        const e = entryById.get(id)!;
        if (isClosedCollision) {
          const allowAux = e.pos === "verb" && CORE_AUX_VERBS.has(e.lemma);
          const allowExactStruct = (e.pos === "prep" || e.pos === "conj" || e.pos === "adv") && e.lemma === token;
          if (!allowAux && !allowExactStruct) continue;
        }
        // Skip etymology > 0 if etymology 0 exists for the same lemma+pos
        if (e.etymology > 0) continue;
        // Skip short (< 3 chars) non-verb words unless they are high-value adverbs/preps
        if (e.lemma.length < 3 && e.pos !== "verb") continue;
        valid.push(e);
      }

      if (valid.length === 0) continue;

      // Disambiguate: prefer the verb over participle-derived adj/noun homographs (e.g. "fait" → faire),
      // and prefer verb/adj over feminine-derived noun homographs (e.g. "bonne" → bon).
      const hasVerb = valid.some((e) => e.pos === "verb");
      const hasVerbOrAdj = hasVerb || valid.some((e) => e.pos === "adj");
      const filtered = valid.filter((e) => {
        if (hasVerb && e.pos === "adj" && verbInflectedForms.has(e.lemma)) return false;
        if (hasVerbOrAdj && e.pos === "noun" && adjAndVerbForms.has(e.lemma)) return false;
        return true;
      });

      for (const e of filtered) {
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

    const existingTotal = existing.stat.listening + existing.stat.reading;
    const score = (e: CurationEntry, s: Stats, t: number) =>
      (e.aiExtras ? 1000 : 0) +
      t * 10 +
      s.exactHits * 2 -
      (POS_PRIORITY[e.pos] ?? 20) * 5;

    if (score(entry, stat, total) > score(existing.entry, existing.stat, existingTotal)) {
      bestByLemma.set(entry.lemma, { entry, stat });
    }
  }

  // Group by level, sort by frequency descending (tie-break: has aiExtras, then lemma asc), assign rank & packNumber.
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

    items.forEach(({ entry, stat }, idx) => {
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
