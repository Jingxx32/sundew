import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dictionaryEntries,
  tcfNoteReviews,
  tcfNotes,
  userVocabDeckProgress,
  vocabDeckEntries,
  vocabularyGaps,
  vocabularyReviewAttempts,
} from "@/lib/db/schema";
import { saveNoteReview } from "@/lib/tcf/notebook/grade";
import { buildWordContent, type DeckCardRating, type WordContent } from "./deck-card";
import { gradeGapInTransaction } from "./gaps";
import type { Dbx } from "./helpers";
import { LEITNER_INTERVAL_DAYS } from "./leitner";
import type { SavedCard } from "./saved-cards";

/**
 * Notebook words for the Claude connector: reads and grading for one learner. Callers decide who that is.
 * Each card keeps the schedule it already has: deck progress for a word in a deck, else the
 * card's word-review gap, else the card itself.
 */

/** Vocabulary cards still in use, newest first. A word dismissed or mastered in word review is left out. */
export async function listOpenSavedCards(userId: string): Promise<SavedCard[]> {
  const rows = await db
    .select({
      cardId: tcfNotes.id,
      gapId: vocabularyGaps.id,
      deckEntryId: vocabDeckEntries.id,
      level: vocabDeckEntries.level,
      entryId: tcfNotes.dictionaryEntryId,
      lemma: tcfNotes.lemma,
      title: tcfNotes.point,
      explanation: tcfNotes.body,
      metIn: tcfNotes.sentence,
      deckStarted: userVocabDeckProgress.createdAt,
      cardDueAt: tcfNotes.dueAt,
      cardReviewedAt: tcfNotes.lastReviewedAt,
      gapDueAt: vocabularyGaps.dueAt,
      gapReviewedAt: vocabularyGaps.lastReviewedAt,
    })
    .from(tcfNotes)
    .leftJoin(vocabDeckEntries, eq(vocabDeckEntries.entryId, tcfNotes.dictionaryEntryId))
    .leftJoin(
      userVocabDeckProgress,
      and(eq(userVocabDeckProgress.deckEntryId, vocabDeckEntries.id), eq(userVocabDeckProgress.userId, tcfNotes.userId)),
    )
    .leftJoin(
      vocabularyGaps,
      and(eq(vocabularyGaps.id, tcfNotes.vocabularyGapId), eq(vocabularyGaps.userId, tcfNotes.userId)),
    )
    .where(
      and(
        eq(tcfNotes.userId, userId),
        eq(tcfNotes.kind, "vocabulary"),
        eq(tcfNotes.status, "active"),
        isNotNull(tcfNotes.lemma),
        or(isNull(vocabularyGaps.id), eq(vocabularyGaps.status, "active")),
      ),
    )
    .orderBy(desc(tcfNotes.createdAt), desc(tcfNotes.id));

  return rows.map(({ deckStarted, cardDueAt, cardReviewedAt, gapDueAt, gapReviewedAt, ...card }) => ({
    ...card,
    lemma: card.lemma!,
    started: (card.deckEntryId ? deckStarted : card.gapId ? gapReviewedAt : cardReviewedAt) !== null,
    dueAt: gapDueAt ?? cardDueAt,
  }));
}

/** Dictionary content by card id. A card written by the tutor may have no entry, and is then absent. */
export async function loadCardContents(cards: SavedCard[]): Promise<Map<string, WordContent>> {
  const entryIds = [...new Set(cards.flatMap((card) => card.entryId ?? []))];
  if (entryIds.length === 0) return new Map();
  const entries = await db.select().from(dictionaryEntries).where(inArray(dictionaryEntries.id, entryIds));
  const contentByEntry = new Map(entries.map((entry) => [entry.id, buildWordContent(entry)]));
  return new Map(
    cards.flatMap((card) => {
      const content = card.entryId ? contentByEntry.get(card.entryId) : undefined;
      return content ? [[card.cardId, content] as const] : [];
    }),
  );
}

/** Notebook words in no deck that were rated since `dayStart`, and how many of those for the first time. */
export async function loadSavedCardDay(userId: string, dayStart: Date): Promise<{ started: number; rated: number }> {
  const since = sql`${dayStart.toISOString()}::timestamptz`;
  const [row] = await db.execute<{ started: number; rated: number }>(sql`
    select
      count(*) filter (where first_at >= ${since})::int as started,
      count(*) filter (where last_at >= ${since})::int as rated
    from (
      select note.id, min(review.at) as first_at, max(review.at) as last_at
      from ${tcfNotes} note
      join lateral (
        select attempt.answered_at as at from ${vocabularyReviewAttempts} attempt
        where attempt.user_id = note.user_id and attempt.gap_id = note.vocabulary_gap_id
        union all
        select card_review.created_at from ${tcfNoteReviews} card_review
        where card_review.user_id = note.user_id and card_review.note_id = note.id
      ) review on true
      where note.user_id = ${userId} and note.kind = 'vocabulary' and note.status <> 'dismissed'
        and not exists (select 1 from ${vocabDeckEntries} deck where deck.entry_id = note.dictionary_entry_id)
      group by note.id
    ) cards
  `);
  return row;
}

type CardGrade = { status: "learning" | "mastered" | "known"; intervalDays: number | null };

/**
 * Rates one card in its own schedule, its gap or else the card. Null when nothing changed: the card
 * is closed or, unless the learner knows the word already, not due yet.
 */
async function gradeCard(tx: Dbx, userId: string, cardId: string, rating: DeckCardRating, now: Date): Promise<CardGrade | null> {
  const [card] = await tx
    .select()
    .from(tcfNotes)
    .where(and(eq(tcfNotes.id, cardId), eq(tcfNotes.userId, userId)))
    .for("update");
  if (!card || card.status !== "active") return null;
  const [gap] = card.vocabularyGapId
    ? await tx
        .select()
        .from(vocabularyGaps)
        .where(and(eq(vocabularyGaps.id, card.vocabularyGapId), eq(vocabularyGaps.userId, userId)))
        .for("update")
    : [];
  if (gap && gap.status !== "active") return null;

  if (rating === "known") {
    if (gap) await tx.update(vocabularyGaps).set({ status: "mastered" }).where(eq(vocabularyGaps.id, gap.id));
    else await tx.update(tcfNotes).set({ status: "mastered" }).where(eq(tcfNotes.id, card.id));
    return { status: "known", intervalDays: null };
  }

  if ((gap ?? card).dueAt > now) return null;
  const correct = rating !== "again";
  const next = gap
    ? await gradeGapInTransaction(tx, userId, gap.id, correct, { answer: null, gradingMethod: "chat" })
    : await saveNoteReview(tx, card, { correct, keepBox: false, generated: null, chosen: null }, now);
  return next.status === "mastered"
    ? { status: "mastered", intervalDays: null }
    : { status: "learning", intervalDays: LEITNER_INTERVAL_DAYS[next.box - 1] };
}

export type RatedCard = CardGrade & { word: string };

/**
 * Rates cards that are in no deck, in one transaction. A card that is not due keeps its schedule, so
 * a repeated call changes nothing. If a card is listed twice, its first rating counts.
 */
export async function rateSavedCards(
  userId: string,
  ratings: { cardId: string; rating: DeckCardRating }[],
): Promise<{ saved: RatedCard[]; notDue: string[]; unknown: string[] }> {
  const ratingById = new Map<string, DeckCardRating>();
  for (const { cardId, rating } of ratings) {
    if (!ratingById.has(cardId)) ratingById.set(cardId, rating);
  }
  const ids = [...ratingById.keys()];
  if (ids.length === 0) return { saved: [], notDue: [], unknown: [] };
  const now = new Date();

  return db.transaction(async (tx) => {
    const cards = await tx
      .select({ id: tcfNotes.id, lemma: tcfNotes.lemma, title: tcfNotes.point })
      .from(tcfNotes)
      .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.kind, "vocabulary"), inArray(tcfNotes.id, ids)))
      // A fixed order, so two saves at once wait for each other instead of deadlocking.
      .orderBy(asc(tcfNotes.id));
    const saved: RatedCard[] = [];
    const notDue: string[] = [];
    for (const card of cards) {
      const grade = await gradeCard(tx, userId, card.id, ratingById.get(card.id)!, now);
      if (grade) saved.push({ word: card.lemma ?? card.title, ...grade });
      else notDue.push(card.id);
    }
    const found = new Set(cards.map((card) => card.id));
    return { saved, notDue, unknown: ids.filter((id) => !found.has(id)) };
  });
}

/** Carries deck ratings over to the same words' notebook cards, so the site does not ask for them again. */
export async function gradeCardsOfDeckWords(
  tx: Dbx,
  userId: string,
  rated: { deckEntryId: string; rating: DeckCardRating }[],
): Promise<void> {
  if (rated.length === 0) return;
  const ratingById = new Map(rated.map(({ deckEntryId, rating }) => [deckEntryId, rating]));
  const cards = await tx
    .select({ id: tcfNotes.id, deckEntryId: vocabDeckEntries.id })
    .from(tcfNotes)
    .innerJoin(vocabDeckEntries, eq(vocabDeckEntries.entryId, tcfNotes.dictionaryEntryId))
    .where(
      and(
        eq(tcfNotes.userId, userId),
        eq(tcfNotes.kind, "vocabulary"),
        inArray(vocabDeckEntries.id, [...ratingById.keys()]),
      ),
    )
    .orderBy(asc(tcfNotes.id));
  const now = new Date();
  for (const card of cards) await gradeCard(tx, userId, card.id, ratingById.get(card.deckEntryId)!, now);
}
