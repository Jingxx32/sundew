import "server-only";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, like, lte, ne, notLike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { documents, tcfNoteReviews, tcfNotes, type TcfNoteKind, type TcfNoteStatus } from "@/lib/db/schema";
import type { NotebookSkill } from "./skill";
import type { WordRecordView } from "./record-view";
import { isTopicForKind, type NoteTopic } from "./topics";
import { formatNotebookContext } from "../tutor/context";
import { notebookCounts, rankNotesForQuestion, type NoteLine } from "./rules";

const ACCURACY_WINDOW_DAYS = 30;
/** Enough to count a notebook for the tutor's overview without loading it all. */
const OVERVIEW_NOTES = 500;
/** How much of each shown note's explanation the tutor sees. */
const EXCERPT_CHARS = 300;

/** Active and mastered cards, newest first. */
export async function listNoteLines(userId: string, limit: number): Promise<NoteLine[]> {
  return db
    .select({
      id: tcfNotes.id,
      kind: tcfNotes.kind,
      point: tcfNotes.point,
      lemma: tcfNotes.lemma,
      comprehensionTag: tcfNotes.comprehensionTag,
      sourceLocator: tcfNotes.sourceLocator,
      createdAt: tcfNotes.createdAt,
      status: tcfNotes.status,
    })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), inArray(tcfNotes.status, ["active", "mastered"])))
    .orderBy(desc(tcfNotes.createdAt))
    .limit(limit);
}

/** Correct / total note reviews over the last 30 days; null when there are none. */
async function recentAccuracy(userId: string): Promise<{ correct: number; total: number } | null> {
  const since = new Date(Date.now() - ACCURACY_WINDOW_DAYS * 86_400_000);
  const [row] = await db
    .select({
      total: count(),
      correct: sql<number>`count(*) filter (where ${tcfNoteReviews.correct})`.mapWith(Number),
    })
    .from(tcfNoteReviews)
    .where(and(eq(tcfNoteReviews.userId, userId), gte(tcfNoteReviews.createdAt, since)));
  return row && row.total > 0 ? { correct: row.correct, total: row.total } : null;
}

export async function loadNotebookContext(
  userId: string,
  q: { skill: "listening" | "reading"; skillTags: string[] | null },
): Promise<string> {
  const [notes, accuracy] = await Promise.all([listNoteLines(userId, OVERVIEW_NOTES), recentAccuracy(userId)]);
  const top = rankNotesForQuestion(notes, q, 8);
  // Only the notes the tutor is shown get their text, so the overview query stays small.
  const excerpts = top.length
    ? await db
        .select({ id: tcfNotes.id, excerpt: sql<string | null>`left(${tcfNotes.body}, ${EXCERPT_CHARS})` })
        .from(tcfNotes)
        .where(and(eq(tcfNotes.userId, userId), inArray(tcfNotes.id, top.map((n) => n.id))))
    : [];
  const byId = new Map(excerpts.map((e) => [e.id, e.excerpt]));
  return formatNotebookContext({
    notes: top.map((n) => ({ ...n, excerpt: byId.get(n.id) ?? null })),
    counts: notebookCounts(notes.filter((n) => n.status === "active")),
    accuracy,
  });
}

/**
 * Records reviewed in notebook review: every kind but vocabulary, plus word records made by the
 * tutor, which carry a full explanation. Other word records are scheduled through word review.
 */
export const IN_NOTEBOOK_REVIEW = or(ne(tcfNotes.kind, "vocabulary"), isNotNull(tcfNotes.sourceMessageId));

/** Active notebook-review cards whose review is due. */
export async function countDueNotes(userId: string, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), IN_NOTEBOOK_REVIEW, lte(tcfNotes.dueAt, now)));
  return row?.n ?? 0;
}

/**
 * Due notebook-review cards per skill; a card whose locator names no skill counts as "unsorted".
 * Unsorted cards are reviewed under Listening, so callers add `unsorted` to `listening`.
 */
export async function countDueNotesBySkill(
  userId: string,
  now: Date,
): Promise<Record<NotebookSkill | "unsorted", number>> {
  const bucket = sql<string>`case
    when ${tcfNotes.sourceLocator} like 'CO-%' then 'listening'
    when ${tcfNotes.sourceLocator} like 'CE-%' then 'reading'
    else 'unsorted' end`;
  const rows = await db
    .select({ bucket, n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), IN_NOTEBOOK_REVIEW, lte(tcfNotes.dueAt, now)))
    .groupBy(bucket);
  const result = { listening: 0, reading: 0, unsorted: 0 };
  for (const row of rows) if (row.bucket in result) result[row.bucket as keyof typeof result] = row.n;
  return result;
}

/** Cards listed under a skill: its own, plus those whose locator names neither skill. */
function listedUnder(skill: NotebookSkill) {
  const otherPrefix = skill === "listening" ? "CE-%" : "CO-%";
  return or(isNull(tcfNotes.sourceLocator), notLike(tcfNotes.sourceLocator, otherPrefix));
}

/** Active notebook-review cards listed under a skill — the length of its notebook page's active list. */
export async function countActiveNotesBySkill(userId: string, skill: NotebookSkill): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), IN_NOTEBOOK_REVIEW, listedUnder(skill)));
  return row?.n ?? 0;
}

/** Active notebook-review cards. */
export async function countActiveNotes(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), IN_NOTEBOOK_REVIEW));
  return row?.n ?? 0;
}

function normalizedLemmaKey(lemma: string): string {
  return lemma.normalize("NFC").trim().toLowerCase();
}

/** This user's vocabulary card for a lemma in any status, compared like findVocabularyDuplicate; newest first. */
export async function findVocabularyNoteByLemma(
  userId: string,
  lemma: string,
): Promise<{ id: string; point: string; status: TcfNoteStatus } | null> {
  const key = normalizedLemmaKey(lemma);
  if (!key) return null;
  const [row] = await db
    .select({ id: tcfNotes.id, point: tcfNotes.point, status: tcfNotes.status })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.kind, "vocabulary"), sql`lower(trim(${tcfNotes.lemma})) = ${key}`))
    .orderBy(desc(tcfNotes.createdAt))
    .limit(1);
  return row ?? null;
}

/** Normalized lemmas that already have an active or mastered vocabulary card in this user's notebook. */
export async function findSavedVocabularyLemmas(userId: string, lemmas: string[]): Promise<Set<string>> {
  const keys = [...new Set(lemmas.map(normalizedLemmaKey).filter(Boolean))];
  if (keys.length === 0) return new Set();
  const rows = await db
    .select({ lemma: tcfNotes.lemma })
    .from(tcfNotes)
    .where(
      and(
        eq(tcfNotes.userId, userId),
        eq(tcfNotes.kind, "vocabulary"),
        inArray(tcfNotes.status, ["active", "mastered"]),
        inArray(sql`lower(trim(${tcfNotes.lemma}))`, keys),
      ),
    );
  return new Set(rows.map((r) => (r.lemma ? normalizedLemmaKey(r.lemma) : "")).filter(Boolean));
}

export type NotebookSource = "all" | "listening" | "reading" | "library";

export type NotebookListItem = {
  noteId: string;
  kind: TcfNoteKind;
  topic: NoteTopic | null;
  status: TcfNoteStatus;
  point: string;
  /** The record's note (Markdown); null for a plain dictionary word. */
  body: string | null;
  sentence: string | null;
  dictionaryEntryId: string | null;
  /** A word record's dictionary view; filled by the caller (getNotebook), null for other kinds. */
  word: WordRecordView | null;
  box: number;
  dueAt: Date;
  sourceLocator: string | null;
  sourceQuestionId: string | null;
  sourceDocumentId: string | null;
  /** Title of the user's own Library document the card came from, if it still exists. */
  documentTitle: string | null;
  /** Reviewed in notebook review (see IN_NOTEBOOK_REVIEW), so its own due date applies. */
  inNotebookReview: boolean;
};

function sourceFilter(source: NotebookSource) {
  if (source === "listening") return like(tcfNotes.sourceLocator, "CO-%");
  if (source === "reading") return like(tcfNotes.sourceLocator, "CE-%");
  if (source === "library") return isNotNull(tcfNotes.sourceDocumentId);
  return undefined;
}

/**
 * Every card of every kind for the notebook page, newest first. "active" also lists mastered
 * cards: they are still in the notebook, and "Already in notebook" may name one.
 */
export async function listNotebook(
  userId: string,
  opts: { source: NotebookSource; status: "active" | "dismissed" },
): Promise<NotebookListItem[]> {
  const rows = await db
    .select({
      noteId: tcfNotes.id,
      kind: tcfNotes.kind,
      topic: tcfNotes.topic,
      status: tcfNotes.status,
      point: tcfNotes.point,
      body: tcfNotes.body,
      sentence: tcfNotes.sentence,
      dictionaryEntryId: tcfNotes.dictionaryEntryId,
      box: tcfNotes.box,
      dueAt: tcfNotes.dueAt,
      sourceLocator: tcfNotes.sourceLocator,
      sourceQuestionId: tcfNotes.sourceQuestionId,
      sourceDocumentId: tcfNotes.sourceDocumentId,
      documentTitle: documents.title,
      inNotebookReview: sql<boolean>`${IN_NOTEBOOK_REVIEW}`,
    })
    .from(tcfNotes)
    // Only the user's own document: a title from someone else's must never show.
    .leftJoin(documents, and(eq(documents.id, tcfNotes.sourceDocumentId), eq(documents.userId, tcfNotes.userId)))
    .where(
      and(
        eq(tcfNotes.userId, userId),
        opts.status === "active" ? inArray(tcfNotes.status, ["active", "mastered"]) : eq(tcfNotes.status, "dismissed"),
        sourceFilter(opts.source),
      ),
    )
    .orderBy(desc(tcfNotes.createdAt));
  return rows.map((r) => ({ ...r, topic: isTopicForKind(r.topic, r.kind) ? r.topic : null, word: null }));
}

/** Lemmas that have a vocabulary card not dismissed: what "In notebook" means (spec §6.4). */
export async function inNotebookLemmas(userId: string, lemmas?: string[]): Promise<Set<string>> {
  if (lemmas && lemmas.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ lemma: tcfNotes.lemma })
    .from(tcfNotes)
    .where(
      and(
        eq(tcfNotes.userId, userId),
        eq(tcfNotes.kind, "vocabulary"),
        ne(tcfNotes.status, "dismissed"),
        isNotNull(tcfNotes.lemma),
        lemmas ? inArray(tcfNotes.lemma, lemmas) : undefined,
      ),
    );
  return new Set(rows.flatMap((r) => (r.lemma ? [r.lemma] : [])));
}
