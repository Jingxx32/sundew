import "server-only";

import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dictionaryEntries,
  tcfNotes,
  userSettings,
  userVocabDeckProgress,
  userVocabulary,
  vocabDeckEntries,
  vocabDeckReviews,
  type VocabDeckStatus,
} from "@/lib/db/schema";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import { addCalendarDays, isValidTimeZone, zonedDateKey, zonedStartOfDay } from "@/lib/date/time-zone";
import { DEFAULT_DAILY_WORDS, isValidDailyWords, type DailyWordLimits } from "./daily-plan";
import { buildStudyCard, type DeckCardRating, type DeckStudyCard } from "./deck-card";
import type { Dbx } from "./helpers";
import { nextIntervals, scheduleReview, type DeckMemory } from "./memory";
import { loadSavedCardDay } from "./saved-words";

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

const memoryColumns = {
  stability: userVocabDeckProgress.stability,
  difficulty: userVocabDeckProgress.difficulty,
  dueAt: userVocabDeckProgress.dueAt,
  lastReviewedAt: userVocabDeckProgress.lastReviewedAt,
  lapseCount: userVocabDeckProgress.lapseCount,
};

export const DAILY_WORDS_KEYS = { newPerDay: "vocab_new_per_day", totalPerDay: "vocab_total_per_day" } as const;

export type DeckSettings = { timeZone: string; limits: DailyWordLimits };

export async function loadDeckSettings(userId: string): Promise<DeckSettings> {
  const rows = await db
    .select({ key: userSettings.key, value: userSettings.value })
    .from(userSettings)
    .where(
      and(
        eq(userSettings.userId, userId),
        inArray(userSettings.key, ["time_zone", DAILY_WORDS_KEYS.newPerDay, DAILY_WORDS_KEYS.totalPerDay]),
      ),
    );
  const values = new Map(rows.map((r) => [r.key, r.value]));
  const timeZone = values.get("time_zone") ?? "UTC";
  const limits = {
    newPerDay: Number(values.get(DAILY_WORDS_KEYS.newPerDay) ?? DEFAULT_DAILY_WORDS.newPerDay),
    totalPerDay: Number(values.get(DAILY_WORDS_KEYS.totalPerDay) ?? DEFAULT_DAILY_WORDS.totalPerDay),
  };
  return {
    timeZone: isValidTimeZone(timeZone) ? timeZone : "UTC",
    limits: isValidDailyWords(limits) ? limits : DEFAULT_DAILY_WORDS,
  };
}

/** The learner's calendar day as a UTC date, so intervals count days and not hours. */
function calendarDay(date: Date, timeZone: string): Date {
  return new Date(`${zonedDateKey(date, timeZone)}T00:00:00Z`);
}

/** The joined columns are all null for a word the learner has not started. */
function toMemory(
  row: Omit<DeckMemory, "lapseCount"> & { lapseCount: number | null },
  timeZone: string,
): DeckMemory {
  const { stability, difficulty, dueAt, lastReviewedAt, lapseCount } = row;
  return {
    stability,
    difficulty,
    dueAt: dueAt && calendarDay(dueAt, timeZone),
    lastReviewedAt: lastReviewedAt && calendarDay(lastReviewedAt, timeZone),
    lapseCount: lapseCount ?? 0,
  };
}

export type DeckDay = { limits: DailyWordLimits; newDone: number; savedDone: number; totalDone: number };

/**
 * Words rated since midnight, on the site and in Claude, notebook words that are in no deck included.
 * A word rated for the first time is new, or saved when it is in the notebook; "known" does not count.
 */
export async function loadDeckDay(userId: string): Promise<DeckDay> {
  const { timeZone, limits } = await loadDeckSettings(userId);
  const dayStart = zonedStartOfDay(zonedDateKey(new Date(), timeZone), timeZone);
  const inNotebook = sql`exists (select 1 from ${tcfNotes} note where note.user_id = ${vocabDeckReviews.userId} and note.kind = 'vocabulary' and note.status <> 'dismissed' and note.dictionary_entry_id = ${vocabDeckEntries.entryId})`;
  const startedToday = sql`${userVocabDeckProgress.reviewCount} = 1`;
  const [[deck], cards] = await Promise.all([
    db
      .select({
        totalDone: sql<number>`count(distinct ${vocabDeckReviews.deckEntryId})::int`,
        newDone: sql<number>`count(distinct ${vocabDeckReviews.deckEntryId}) filter (where ${startedToday} and not ${inNotebook})::int`,
        savedDone: sql<number>`count(distinct ${vocabDeckReviews.deckEntryId}) filter (where ${startedToday} and ${inNotebook})::int`,
      })
      .from(vocabDeckReviews)
      .innerJoin(vocabDeckEntries, eq(vocabDeckEntries.id, vocabDeckReviews.deckEntryId))
      .leftJoin(
        userVocabDeckProgress,
        and(
          eq(userVocabDeckProgress.userId, vocabDeckReviews.userId),
          eq(userVocabDeckProgress.deckEntryId, vocabDeckReviews.deckEntryId),
        ),
      )
      .where(and(eq(vocabDeckReviews.userId, userId), gte(vocabDeckReviews.reviewedAt, dayStart))),
    loadSavedCardDay(userId, dayStart),
  ]);
  return {
    limits,
    newDone: deck.newDone,
    savedDone: deck.savedDone + cards.started,
    totalDone: deck.totalDone + cards.rated,
  };
}

/** The level of the word rated last, or null before the first rating. */
export async function loadLastStudiedLevel(userId: string): Promise<CefrLevel | null> {
  const [row] = await db
    .select({ level: vocabDeckEntries.level })
    .from(userVocabDeckProgress)
    .innerJoin(vocabDeckEntries, eq(vocabDeckEntries.id, userVocabDeckProgress.deckEntryId))
    .where(and(eq(userVocabDeckProgress.userId, userId), gt(userVocabDeckProgress.reviewCount, 0)))
    .orderBy(desc(userVocabDeckProgress.lastReviewedAt))
    .limit(1);
  return row?.level ?? null;
}

export async function loadDeckOverview(userId: string): Promise<DeckOverview> {
  const rows = await db
    .select({
      level: vocabDeckEntries.level,
      total: sql<number>`count(*)::int`,
      packCount: sql<number>`coalesce(max(${vocabDeckEntries.packNumber}), 0)::int`,
      known: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'known')::int`,
      learning: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'learning')::int`,
      mastered: sql<number>`count(*) filter (where ${userVocabDeckProgress.status} = 'mastered')::int`,
      due: sql<number>`count(*) filter (where ${userVocabDeckProgress.dueAt} <= now())::int`,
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

/**
 * Cards to study: unseen words in deck order ("learn"), or due words, longest overdue first ("review").
 * `deckEntryIds` keeps only these words, `skipDeckEntryIds` leaves these out.
 */
export async function loadStudyCards(
  userId: string,
  params: {
    level?: CefrLevel;
    mode: "learn" | "review";
    packNumber?: number;
    limit?: number;
    deckEntryIds?: string[];
    skipDeckEntryIds?: string[];
  },
): Promise<DeckStudyCard[]> {
  const now = new Date();
  const limit = Math.min(Math.max(params.limit ?? (params.mode === "learn" ? 15 : 25), 1), 50);

  const conditions = params.level ? [eq(vocabDeckEntries.level, params.level)] : [];
  if (params.packNumber !== undefined) {
    conditions.push(eq(vocabDeckEntries.packNumber, params.packNumber));
  }
  if (params.deckEntryIds) conditions.push(inArray(vocabDeckEntries.id, params.deckEntryIds));
  if (params.skipDeckEntryIds?.length) conditions.push(notInArray(vocabDeckEntries.id, params.skipDeckEntryIds));
  if (params.mode === "learn") {
    conditions.push(isNull(userVocabDeckProgress.deckEntryId));
  } else {
    conditions.push(lte(userVocabDeckProgress.dueAt, now));
  }

  const [rows, lookupRows, { timeZone }] = await Promise.all([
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
        reviewCount: userVocabDeckProgress.reviewCount,
        ...memoryColumns,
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
    loadDeckSettings(userId),
  ]);
  const today = calendarDay(now, timeZone);

  const lookupSet = new Set(lookupRows.map((r) => r.lemma));

  return rows.map((r) =>
    buildStudyCard({
      ...r,
      intervals: nextIntervals(toMemory(r, timeZone), today),
      inUserLookups: lookupSet.has(r.lemma),
    }),
  );
}

export type SavedDeckWord = {
  deckEntryId: string;
  word: string;
  status: VocabDeckStatus;
  dueAt: Date | null;
  /** Days until it comes due; null when known. */
  intervalDays: number | null;
};

/**
 * Rates deck words in one transaction. With `onlyIfDue`, a word that is neither new nor due keeps
 * its schedule, so a repeated call cannot move it ahead ("known" always counts). That condition is
 * part of the write, so it also holds for two calls at once. If a word is listed twice, its first
 * rating counts. Words come due at the start of a day, whatever the hour they were rated.
 * `onSaved` runs in the same transaction, with the words that were written.
 */
export async function rateDeckWords(
  userId: string,
  ratings: { deckEntryId: string; rating: DeckCardRating }[],
  {
    onlyIfDue = false,
    onSaved,
  }: {
    onlyIfDue?: boolean;
    onSaved?: (tx: Dbx, saved: { deckEntryId: string; rating: DeckCardRating }[]) => Promise<void>;
  } = {},
): Promise<{ saved: SavedDeckWord[]; notDue: string[]; unknown: string[] }> {
  const now = new Date();
  const ratingById = new Map<string, DeckCardRating>();
  for (const { deckEntryId, rating } of ratings) {
    if (!ratingById.has(deckEntryId)) ratingById.set(deckEntryId, rating);
  }
  const ids = [...ratingById.keys()];
  if (ids.length === 0) return { saved: [], notDue: [], unknown: [] };
  const { timeZone } = await loadDeckSettings(userId);
  const today = calendarDay(now, timeZone);
  const dueIn = (days: number) => zonedStartOfDay(addCalendarDays(zonedDateKey(now, timeZone), days), timeZone);

  return db.transaction(async (tx) => {
    const words = await tx
      .select({
        deckEntryId: vocabDeckEntries.id,
        word: dictionaryEntries.lemma,
        reviewCount: userVocabDeckProgress.reviewCount,
        ...memoryColumns,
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
      .where(inArray(vocabDeckEntries.id, ids))
      // A fixed order, so two saves at once wait for each other instead of deadlocking.
      .orderBy(asc(vocabDeckEntries.id));
    const wordById = new Map(words.map((w) => [w.deckEntryId, w.word]));
    const intervalById = new Map<string, number>();
    const unknown = ids.filter((id) => !wordById.has(id));
    if (words.length === 0) return { saved: [], notDue: [], unknown };

    const rows = words.map((w) => {
      const rating = ratingById.get(w.deckEntryId)!;
      const memory = toMemory(w, timeZone);
      const next = rating === "known" ? null : scheduleReview(memory, rating, today);
      if (next) intervalById.set(w.deckEntryId, next.intervalDays);
      return {
        userId,
        deckEntryId: w.deckEntryId,
        status: next?.status ?? ("known" as const),
        stability: next?.stability ?? memory.stability,
        difficulty: next?.difficulty ?? memory.difficulty,
        dueAt: next && dueIn(next.intervalDays),
        reviewCount: (w.reviewCount ?? 0) + 1,
        lapseCount: memory.lapseCount + (rating === "again" ? 1 : 0),
        lastReviewedAt: now,
        updatedAt: now,
      };
    });

    const written = await tx
      .insert(userVocabDeckProgress)
      .values(rows)
      .onConflictDoUpdate({
        target: [userVocabDeckProgress.userId, userVocabDeckProgress.deckEntryId],
        set: {
          status: sql`excluded.status`,
          stability: sql`excluded.stability`,
          difficulty: sql`excluded.difficulty`,
          dueAt: sql`excluded.due_at`,
          reviewCount: sql`excluded.review_count`,
          lapseCount: sql`excluded.lapse_count`,
          lastReviewedAt: now,
          updatedAt: now,
        },
        setWhere: onlyIfDue ? or(sql`excluded.status = 'known'`, lte(userVocabDeckProgress.dueAt, now)) : undefined,
      })
      .returning({
        deckEntryId: userVocabDeckProgress.deckEntryId,
        status: userVocabDeckProgress.status,
        dueAt: userVocabDeckProgress.dueAt,
      });

    const reviews = written.flatMap(({ deckEntryId }) => {
      const rating = ratingById.get(deckEntryId)!;
      return rating === "known" ? [] : [{ userId, deckEntryId, rating, reviewedAt: now }];
    });
    if (reviews.length > 0) await tx.insert(vocabDeckReviews).values(reviews);
    await onSaved?.(tx, written.map(({ deckEntryId }) => ({ deckEntryId, rating: ratingById.get(deckEntryId)! })));

    const writtenIds = new Set(written.map((w) => w.deckEntryId));
    return {
      saved: written.map((w) => ({
        ...w,
        word: wordById.get(w.deckEntryId)!,
        intervalDays: intervalById.get(w.deckEntryId) ?? null,
      })),
      notDue: words.map((w) => w.deckEntryId).filter((id) => !writtenIds.has(id)),
      unknown,
    };
  });
}
