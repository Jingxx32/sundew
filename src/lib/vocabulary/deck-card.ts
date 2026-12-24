/** Pure display helpers for leveled vocabulary cards. Scheduling lives in `memory.ts`. */
import type { CefrLevel } from "@/lib/cefr";
import { pickCardGlosses } from "./deck-curation";
import type { DeckRating } from "./memory";
import type { DictAiExtras, DictAudio, DictExample, DictPos, DictSense } from "@/lib/dictionary/types";
import type { VocabDeckStatus } from "@/lib/db/schema";

/** "known" takes the word out of review; it is not an FSRS rating. */
export type DeckCardRating = DeckRating | "known";

/** Short interval label for a rating button: 3d, 1.9mo, 1.6y. */
export function formatInterval(days: number): string {
  const short = (value: number) => value.toFixed(1).replace(/\.0$/, "");
  if (days < 31) return `${days}d`;
  return days < 365 ? `${short(days / 30.4)}mo` : `${short(days / 365)}y`;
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
  /** Days until the next review for each rating. */
  intervals: Record<DeckRating, number>;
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
  intervals: Record<DeckRating, number>;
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
    intervals: row.intervals,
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
