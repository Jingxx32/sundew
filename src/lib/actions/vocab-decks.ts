"use server";

import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  dictionaryEntries,
  userVocabDeckProgress,
  userVocabulary,
  vocabDeckEntries,
  type VocabDeckStatus,
} from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/session";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import {
  buildStudyCard,
  scheduleDeckRating,
  type DeckCardRating,
  type DeckStudyCard,
} from "@/lib/vocabulary/deck-card";
import { pickCardGlosses } from "@/lib/vocabulary/deck-curation";

/* ------------------------------------------------------------------ */
/*  Types                                                               */
/* ------------------------------------------------------------------ */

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

export type DeckPackSummary = {
  packNumber: number;
  rankStart: number;
  rankEnd: number;
  total: number;
  known: number;
  learning: number;
  mastered: number;
  due: number;
  newCount: number;
  sampleWords: string[];
};

export type DeckWordRow = {
  deckEntryId: string;
  entryId: string;
  rank: number;
  packNumber: number;
  lemma: string;
  pos: (typeof dictionaryEntries.$inferSelect)["pos"];
  gender: string | null;
  ipa: string | null;
  audioUrl: string | null;
  primaryGloss: string;
  listeningCount: number;
  readingCount: number;
  totalCount: number;
  status: VocabDeckStatus | null; // null = new
  box: number;
  dueAt: string | null;
  inUserLookups: boolean;
};

export type DeckLevelDetail = {
  summary: DeckLevelSummary;
  packs: DeckPackSummary[];
  words: DeckWordRow[];
};

/* ------------------------------------------------------------------ */
/*  Reads                                                               */
/* ------------------------------------------------------------------ */

export async function getDueDeckCount(): Promise<number> {
  const user = await requireUser();
  const now = new Date();
  const row = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(userVocabDeckProgress)
    .where(
      and(
        eq(userVocabDeckProgress.userId, user.id),
        eq(userVocabDeckProgress.status, "learning"),
        lte(userVocabDeckProgress.dueAt, now),
      ),
    )
    .then((rows) => rows[0]);
  return Number(row?.count ?? 0);
}

export async function getDeckOverview(): Promise<DeckOverview> {
  const user = await requireUser();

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
        eq(userVocabDeckProgress.userId, user.id),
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

export async function getLevelDetail(level: CefrLevel): Promise<DeckLevelDetail> {
  const user = await requireUser();
  const now = new Date();

  const [rows, lookupRows] = await Promise.all([
    db
      .select({
        deckEntryId: vocabDeckEntries.id,
        entryId: vocabDeckEntries.entryId,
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
        aiExtras: dictionaryEntries.aiExtras,
        status: userVocabDeckProgress.status,
        box: userVocabDeckProgress.box,
        dueAt: userVocabDeckProgress.dueAt,
      })
      .from(vocabDeckEntries)
      .innerJoin(dictionaryEntries, eq(dictionaryEntries.id, vocabDeckEntries.entryId))
      .leftJoin(
        userVocabDeckProgress,
        and(
          eq(userVocabDeckProgress.deckEntryId, vocabDeckEntries.id),
          eq(userVocabDeckProgress.userId, user.id),
        ),
      )
      .where(eq(vocabDeckEntries.level, level))
      .orderBy(asc(vocabDeckEntries.rank)),
    db
      .select({ lemma: userVocabulary.lemma })
      .from(userVocabulary)
      .where(eq(userVocabulary.userId, user.id)),
  ]);

  const lookupSet = new Set(lookupRows.map((r) => r.lemma));

  const words: DeckWordRow[] = [];
  const packMap = new Map<number, DeckPackSummary>();

  let known = 0;
  let learning = 0;
  let mastered = 0;
  let due = 0;

  for (const r of rows) {
    const isDue = r.status === "learning" && r.dueAt !== null && r.dueAt <= now;
    if (r.status === "known") known++;
    else if (r.status === "learning") learning++;
    else if (r.status === "mastered") mastered++;
    if (isDue) due++;

    const { primary } = pickCardGlosses(r.senses, r.aiExtras);
    words.push({
      deckEntryId: r.deckEntryId,
      entryId: r.entryId,
      rank: r.rank,
      packNumber: r.packNumber,
      lemma: r.lemma,
      pos: r.pos,
      gender: r.gender,
      ipa: r.ipa,
      audioUrl: r.audio[0]?.url ?? null,
      primaryGloss: primary,
      listeningCount: r.listeningCount,
      readingCount: r.readingCount,
      totalCount: r.totalCount,
      status: r.status ?? null,
      box: r.box ?? 1,
      dueAt: r.dueAt ? r.dueAt.toISOString() : null,
      inUserLookups: lookupSet.has(r.lemma),
    });

    let pack = packMap.get(r.packNumber);
    if (!pack) {
      pack = {
        packNumber: r.packNumber,
        rankStart: r.rank,
        rankEnd: r.rank,
        total: 0,
        known: 0,
        learning: 0,
        mastered: 0,
        due: 0,
        newCount: 0,
        sampleWords: [],
      };
      packMap.set(r.packNumber, pack);
    }
    pack.rankEnd = Math.max(pack.rankEnd, r.rank);
    pack.total++;
    if (r.status === "known") pack.known++;
    else if (r.status === "learning") pack.learning++;
    else if (r.status === "mastered") pack.mastered++;
    else pack.newCount++;
    if (isDue) pack.due++;
    if (pack.sampleWords.length < 5) pack.sampleWords.push(r.lemma);
  }

  const packs = [...packMap.values()].sort((a, b) => a.packNumber - b.packNumber);
  const summary: DeckLevelSummary = {
    level,
    total: words.length,
    known,
    learning,
    mastered,
    due,
    newCount: Math.max(0, words.length - known - learning - mastered),
    packCount: packs.length,
  };

  return { summary, packs, words };
}

export async function getDeckStudySession(params: {
  level: CefrLevel;
  mode: "learn" | "review";
  packNumber?: number;
  limit?: number;
}): Promise<DeckStudyCard[]> {
  const user = await requireUser();
  const now = new Date();
  const limit = Math.min(Math.max(params.limit ?? (params.mode === "learn" ? 15 : 25), 1), 50);

  const conditions = [eq(vocabDeckEntries.level, params.level)];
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
          eq(userVocabDeckProgress.userId, user.id),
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
      .where(eq(userVocabulary.userId, user.id)),
  ]);

  const lookupSet = new Set(lookupRows.map((r) => r.lemma));

  return rows.map((r) =>
    buildStudyCard({
      ...r,
      inUserLookups: lookupSet.has(r.lemma),
    }),
  );
}

/* ------------------------------------------------------------------ */
/*  Mutations                                                           */
/* ------------------------------------------------------------------ */

function revalidateDeckPaths() {
  revalidatePath("/vocabulary");
  revalidatePath("/vocabulary/decks", "layout");
  revalidatePath("/review");
}

export async function gradeDeckCard(input: {
  deckEntryId: string;
  rating: DeckCardRating;
}): Promise<{ status: VocabDeckStatus; box: number; dueAt: string | null }> {
  const user = await requireUser();
  const now = new Date();

  const existing = await db
    .select({
      box: userVocabDeckProgress.box,
      reviewCount: userVocabDeckProgress.reviewCount,
      lapseCount: userVocabDeckProgress.lapseCount,
    })
    .from(userVocabDeckProgress)
    .where(
      and(
        eq(userVocabDeckProgress.userId, user.id),
        eq(userVocabDeckProgress.deckEntryId, input.deckEntryId),
      ),
    )
    .limit(1)
    .then((rows) => rows[0]);

  const currentBox = existing?.box ?? 1;
  const next = scheduleDeckRating(currentBox, input.rating, now);

  await db
    .insert(userVocabDeckProgress)
    .values({
      userId: user.id,
      deckEntryId: input.deckEntryId,
      status: next.status,
      box: next.box,
      dueAt: next.dueAt,
      reviewCount: (existing?.reviewCount ?? 0) + 1,
      lapseCount: (existing?.lapseCount ?? 0) + (next.lapsed ? 1 : 0),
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
    });

  revalidateDeckPaths();

  return {
    status: next.status,
    box: next.box,
    dueAt: next.dueAt ? next.dueAt.toISOString() : null,
  };
}

export async function setDeckWordStatus(input: {
  deckEntryId: string;
  status: VocabDeckStatus | "new";
}): Promise<void> {
  const user = await requireUser();
  const now = new Date();

  if (input.status === "new") {
    await db
      .delete(userVocabDeckProgress)
      .where(
        and(
          eq(userVocabDeckProgress.userId, user.id),
          eq(userVocabDeckProgress.deckEntryId, input.deckEntryId),
        ),
      );
    revalidateDeckPaths();
    return;
  }

  const box = input.status === "learning" ? 1 : 5;
  const dueAt = input.status === "learning" ? now : null;

  await db
    .insert(userVocabDeckProgress)
    .values({
      userId: user.id,
      deckEntryId: input.deckEntryId,
      status: input.status,
      box,
      dueAt,
      lastReviewedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [userVocabDeckProgress.userId, userVocabDeckProgress.deckEntryId],
      set: {
        status: input.status,
        box,
        dueAt,
        updatedAt: now,
      },
    });

  revalidateDeckPaths();
}

export async function batchMarkDeckWordsKnown(deckEntryIds: string[]): Promise<number> {
  const user = await requireUser();
  const uniqueIds = [...new Set(deckEntryIds)].slice(0, 100);
  if (uniqueIds.length === 0) return 0;

  const now = new Date();
  await db
    .insert(userVocabDeckProgress)
    .values(
      uniqueIds.map((deckEntryId) => ({
        userId: user.id,
        deckEntryId,
        status: "known" as const,
        box: 5,
        dueAt: null,
        lastReviewedAt: now,
        updatedAt: now,
      })),
    )
    .onConflictDoUpdate({
      target: [userVocabDeckProgress.userId, userVocabDeckProgress.deckEntryId],
      set: {
        status: "known",
        box: 5,
        dueAt: null,
        updatedAt: now,
      },
    });

  revalidateDeckPaths();
  return uniqueIds.length;
}
