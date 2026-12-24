import "server-only";

import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dictionaryEntries,
  userVocabDeckProgress,
  userVocabulary,
  vocabDeckEntries,
  type VocabDeckStatus,
} from "@/lib/db/schema";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import { buildStudyCard, scheduleDeckRating, type DeckCardRating, type DeckStudyCard } from "./deck-card";

/**
 * Leveled-deck reads and grading for one learner, shared by the site's server actions
 * and the Claude connector (`/api/mcp`). Callers decide who the learner is.
 */

export type DeckLevelSummary = {
  level: CefrLevel;
  total: number;
  known: number;
  learning: number;
  mastered: number;
  due: number;
  newCount: number;
  packCount: number;
};

export type DeckOverview = {
  levels: DeckLevelSummary[];
  totalWords: number;
  totalCompleted: number; // known + mastered
  totalDue: number;
  firstDueLevel: CefrLevel | null;
};

export async function loadDeckOverview(userId: string): Promise<DeckOverview> {
  const rows = await db
    .select({
      level: vocabDeckEntries.level,
      total: sql<number>`count(*)::int`,
      packCount: sql<number>`coalesce(max(${vocabDeckEntries.packNumber}), 0)::int`,
      known: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'known')::int`,
      learning: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'learning')::int`,
      mastered: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'mastered')::int`,
      due: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'learning' and ${userVocabDeckProgress.dueAt} <= now())::int`,
    })
    .from(vocabDeckEntries)
    .leftJoin(
      userVocabDeckProgress,
      and(
        eq(userVocabDeckProgress.deckEntryId, vocabDeckEntries.id),
        eq(userVocabDeckProgress.userId, userId),
      ),
    )
    .groupBy(vocabDeckEntries.level);

  const byLevel = new Map(rows.map((r) => [r.level, r]));

  const levels: DeckLevelSummary[] = CEFR_LEVELS.map((level) => {
    const r = byLevel.get(level);
    const total = Number(r?.total ?? 0);
    const known = Number(r?.known ?? 0);
    const learning = Number(r?.learning ?? 0);
    const mastered = Number(r?.mastered ?? 0);
    const due = Number(r?.due ?? 0);
    return {
      level,
      total,
      known,
      learning,
      mastered,
      due,
      newCount: Math.max(0, total - known - learning - mastered),
      packCount: Number(r?.packCount ?? 0),
    };
  });

  const totalWords = levels.reduce((s, l) => s + l.total, 0);
  const totalCompleted = levels.reduce((s, l) => s + l.known + l.mastered, 0);
  const totalDue = levels.reduce((s, l) => s + l.due, 0);
  const firstDueLevel = levels.find((l) => l.due > 0)?.level ?? null;

  return { levels, totalWords, totalCompleted, totalDue, firstDueLevel };
}

/** Cards to study: unseen words by frequency ("learn"), or due words, longest overdue first ("review"). */
export async function loadStudyCards(
  userId: string,
  params: { level?: CefrLevel; mode: "learn" | "review"; packNumber?: number; limit?: number },
): Promise<DeckStudyCard[]> {
  const now = new Date();
  const limit = Math.min(Math.max(params.limit ?? (params.mode === "learn" ? 15 : 25), 1), 50);

  const conditions = params.level ? [eq(vocabDeckEntries.level, params.level)] : [];
  if (params.packNumber !== undefined) {
    conditions.push(eq(vocabDeckEntries.packNumber, params.packNumber));
  }
  if (params.mode === "learn") {
    conditions.push(isNull(userVocabDeckProgress.deckEntryId));
  } else {
    conditions.push(eq(userVocabDeckProgress.status, "learning"));
    conditions.push(lte(userVocabDeckProgress.dueAt, now));
  }

  const [rows, lookupRows] = await Promise.all([
    db
      .select({
        deckEntryId: vocabDeckEntries.id,
        entryId: vocabDeckEntries.entryId,
        level: vocabDeckEntries.level,
        rank: vocabDeckEntries.rank,
        packNumber: vocabDeckEntries.packNumber,
        listeningCount: vocabDeckEntries.listeningCount,
        readingCount: vocabDeckEntries.readingCount,
        totalCount: vocabDeckEntries.totalCount,
        lemma: dictionaryEntries.lemma,
        pos: dictionaryEntries.pos,
        gender: dictionaryEntries.gender,
        ipa: dictionaryEntries.ipa,
        audio: dictionaryEntries.audio,
        senses: dictionaryEntries.senses,
        synonyms: dictionaryEntries.synonyms,
        aiExtras: dictionaryEntries.aiExtras,
        status: userVocabDeckProgress.status,
        box: userVocabDeckProgress.box,
        reviewCount: userVocabDeckProgress.reviewCount,
      })
      .from(vocabDeckEntries)
      .innerJoin(dictionaryEntries, eq(dictionaryEntries.id, vocabDeckEntries.entryId))
      .leftJoin(
        userVocabDeckProgress,
        and(
          eq(userVocabDeckProgress.deckEntryId, vocabDeckEntries.id),
          eq(userVocabDeckProgress.userId, userId),
        ),
      )
      .where(and(...conditions))
      .orderBy(
        params.mode === "review"
          ? asc(userVocabDeckProgress.dueAt)
          : asc(vocabDeckEntries.rank),
      )
      .limit(limit),
    db
      .select({ lemma: userVocabulary.lemma })
      .from(userVocabulary)
      .where(eq(userVocabulary.userId, userId)),
  ]);

  const lookupSet = new Set(lookupRows.map((r) => r.lemma));

  return rows.map((r) =>
    buildStudyCard({
      ...r,
      inUserLookups: lookupSet.has(r.lemma),
    }),
  );
}

export type DeckRatingResult = {
  /** False when `onlyIfDue` left the word as it was. */
  recorded: boolean;
  status: VocabDeckStatus;
  box: number;
  dueAt: Date | null;
};

/**
 * Rates one deck word; null when the word is not in the decks. With `onlyIfDue`, a word that
 * is neither new nor due keeps its schedule, so a repeated call cannot move it ahead
 * ("known" always counts). The condition is part of the write, so it also holds for two
 * calls at once.
 */
export async function rateDeckWord(
  userId: string,
  input: { deckEntryId: string; rating: DeckCardRating },
  { onlyIfDue = false }: { onlyIfDue?: boolean } = {},
): Promise<DeckRatingResult | null> {
  const now = new Date();
  const progress = {
    status: userVocabDeckProgress.status,
    box: userVocabDeckProgress.box,
    dueAt: userVocabDeckProgress.dueAt,
  };

  const [word] = await db
    .select({ ...progress, reviewCount: userVocabDeckProgress.reviewCount, lapseCount: userVocabDeckProgress.lapseCount })
    .from(vocabDeckEntries)
    .leftJoin(
      userVocabDeckProgress,
      and(
        eq(userVocabDeckProgress.deckEntryId, vocabDeckEntries.id),
        eq(userVocabDeckProgress.userId, userId),
      ),
    )
    .where(eq(vocabDeckEntries.id, input.deckEntryId))
    .limit(1);
  if (!word) return null;

  const next = scheduleDeckRating(word.box ?? 1, input.rating, now);

  const [saved] = await db
    .insert(userVocabDeckProgress)
    .values({
      userId,
      deckEntryId: input.deckEntryId,
      status: next.status,
      box: next.box,
      dueAt: next.dueAt,
      reviewCount: (word.reviewCount ?? 0) + 1,
      lapseCount: (word.lapseCount ?? 0) + (next.lapsed ? 1 : 0),
      lastReviewedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [userVocabDeckProgress.userId, userVocabDeckProgress.deckEntryId],
      set: {
        status: next.status,
        box: next.box,
        dueAt: next.dueAt,
        reviewCount: sql`${userVocabDeckProgress.reviewCount} + 1`,
        lapseCount: next.lapsed
          ? sql`${userVocabDeckProgress.lapseCount} + 1`
          : userVocabDeckProgress.lapseCount,
        lastReviewedAt: now,
        updatedAt: now,
      },
      setWhere:
        onlyIfDue && input.rating !== "known"
          ? and(eq(userVocabDeckProgress.status, "learning"), lte(userVocabDeckProgress.dueAt, now))
          : undefined,
    })
    .returning(progress);
  if (saved) return { recorded: true, ...saved };

  const [current] = await db
    .select(progress)
    .from(userVocabDeckProgress)
    .where(
      and(eq(userVocabDeckProgress.userId, userId), eq(userVocabDeckProgress.deckEntryId, input.deckEntryId)),
    )
    .limit(1);
  return current ? { recorded: false, ...current } : null;
}
