/**
 * Pure scheduling and display helpers for Leveled Vocabulary cards.
 * Reuses the app's Leitner intervals (1/2/4/8/16 days) plus "known" (skip forever)
 * and "hard" (keep box, due tomorrow).
 */
import type { CefrLevel } from "@/lib/cefr";
import { LEITNER_INTERVAL_DAYS, leitnerAfter, leitnerAfterHint } from "./leitner";
import { pickCardGlosses } from "./deck-curation";
import type { DictAiExtras, DictAudio, DictExample, DictPos, DictSense } from "@/lib/dictionary/types";
import type { VocabDeckStatus } from "@/lib/db/schema";

export type DeckCardRating = "again" | "hard" | "good" | "known";

export type DeckProgressUpdate = {
  status: VocabDeckStatus;
  box: number;
  dueAt: Date | null;
  lapsed: boolean;
};

/** Compute next Leitner state for a leveled-vocabulary rating. */
export function scheduleDeckRating(
  currentBox: number,
  rating: DeckCardRating,
  now: Date,
): DeckProgressUpdate {
  if (rating === "known") {
    return { status: "known", box: 5, dueAt: null, lapsed: false };
  }
  if (rating === "again") {
    const next = leitnerAfter(currentBox, false, now);
    return { status: "learning", box: next.box, dueAt: next.dueAt, lapsed: true };
  }
  if (rating === "hard") {
    const next = leitnerAfterHint(Math.max(1, currentBox), now);
    return { status: "learning", box: next.box, dueAt: next.dueAt, lapsed: false };
  }
  // "good"
  const next = leitnerAfter(Math.max(1, currentBox), true, now);
  return {
    status: next.status === "mastered" ? "mastered" : "learning",
    box: next.box,
    dueAt: next.dueAt,
    lapsed: false,
  };
}

/** Human-readable next-interval label for the "Good" button. */
export function nextGoodLabel(currentBox: number): string {
  if (currentBox >= 5) return "Mastered";
  const days = LEITNER_INTERVAL_DAYS[currentBox] ?? 16;
  return days === 1 ? "1d" : `${days}d`;
}

export type DeckStudyCard = {
  deckEntryId: string;
  entryId: string;
  level: CefrLevel;
  rank: number;
  packNumber: number;
  lemma: string;
  pos: DictPos;
  gender: string | null;
  ipa: string | null;
  audioUrl: string | null;
  primaryGloss: string;
  secondaryGlosses: string[];
  examples: DictExample[];
  collocations: DictExample[];
  synonyms: string[];
  listeningCount: number;
  readingCount: number;
  totalCount: number;
  /** Current user progress (null = brand new / unseen). */
  status: VocabDeckStatus | null;
  box: number;
  reviewCount: number;
  inUserLookups: boolean;
};

export function buildStudyCard(row: {
  deckEntryId: string;
  entryId: string;
  level: CefrLevel;
  rank: number;
  packNumber: number;
  listeningCount: number;
  readingCount: number;
  totalCount: number;
  lemma: string;
  pos: DictPos;
  gender: string | null;
  ipa: string | null;
  audio: DictAudio[];
  senses: DictSense[];
  synonyms: string[];
  aiExtras: DictAiExtras | null;
  status: VocabDeckStatus | null;
  box: number | null;
  reviewCount: number | null;
  inUserLookups: boolean;
}): DeckStudyCard {
  const { primary, secondary } = pickCardGlosses(row.senses, row.aiExtras);

  // Prefer AI examples (clean, learner-friendly with English), fallback to Wiktionary sense examples.
  const aiExamples = row.aiExtras?.examples ?? [];
  const wikiExamples: DictExample[] = [];
  if (aiExamples.length === 0) {
    for (const s of row.senses) {
      for (const ex of s.examples) {
        if (ex.fr && wikiExamples.length < 2) wikiExamples.push(ex);
      }
      if (wikiExamples.length >= 2) break;
    }
  }

  const synonyms =
    row.aiExtras?.synonyms && row.aiExtras.synonyms.length > 0
      ? row.aiExtras.synonyms.slice(0, 4)
      : row.synonyms.slice(0, 4);

  return {
    deckEntryId: row.deckEntryId,
    entryId: row.entryId,
    level: row.level,
    rank: row.rank,
    packNumber: row.packNumber,
    lemma: row.lemma,
    pos: row.pos,
    gender: row.gender,
    ipa: row.ipa,
    audioUrl: row.audio[0]?.url ?? null,
    primaryGloss: primary,
    secondaryGlosses: secondary,
    examples: aiExamples.length > 0 ? aiExamples.slice(0, 2) : wikiExamples,
    collocations: (row.aiExtras?.collocations ?? []).slice(0, 3),
    synonyms,
    listeningCount: row.listeningCount,
    readingCount: row.readingCount,
    totalCount: row.totalCount,
    status: row.status,
    box: row.box ?? 1,
    reviewCount: row.reviewCount ?? 0,
    inUserLookups: row.inUserLookups,
  };
}

/** Format POS + gender badge cleanly, e.g. "noun · f." or "verb". */
export function formatPosBadge(pos: DictPos, gender: string | null): string {
  const posLabel: Record<DictPos, string> = {
    noun: "noun",
    verb: "verb",
    adj: "adj.",
    adv: "adv.",
    pron: "pron.",
    prep: "prep.",
    conj: "conj.",
    det: "det.",
    article: "art.",
    intj: "intj.",
    num: "num.",
    phrase: "phrase",
    prep_phrase: "prep. phrase",
    contraction: "contraction",
    particle: "particle",
  };
  const base = posLabel[pos] ?? pos;
  if (pos === "noun" && gender) {
    const g = gender === "m" ? "m." : gender === "f" ? "f." : gender;
    return `${base} · ${g}`;
  }
  return base;
}
