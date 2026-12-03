import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, ne, notLike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { tcfNoteReviews, tcfNotes, type TcfNoteKind, type TcfNoteStatus } from "@/lib/db/schema";
import { skillFromLocator, type NotebookSkill } from "./skill";
import { formatNotebookContext } from "../tutor/context";
import { notebookCounts, rankNotesForQuestion, type NoteLine } from "./rules";

const ACCURACY_WINDOW_DAYS = 30;
/** Enough to count a notebook for the tutor's overview without loading it all. */
const OVERVIEW_NOTES = 500;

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
  return formatNotebookContext({ notes: rankNotesForQuestion(notes, q, 8), counts: notebookCounts(notes.filter((n) => n.status === "active")), accuracy });
}

/** Active non-vocabulary cards whose review is due. */
export async function countDueNotes(userId: string, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), ne(tcfNotes.kind, "vocabulary"), lte(tcfNotes.dueAt, now)));
  return row?.n ?? 0;
}

/**
 * Due non-vocabulary cards per skill; a card whose locator names no skill counts as "unsorted".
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
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), ne(tcfNotes.kind, "vocabulary"), lte(tcfNotes.dueAt, now)))
    .groupBy(bucket);
  const result = { listening: 0, reading: 0, unsorted: 0 };
  for (const row of rows) if (row.bucket in result) result[row.bucket as keyof typeof result] = row.n;
  return result;
}

export type NotebookListItem = {
  noteId: string;
  kind: Exclude<TcfNoteKind, "vocabulary">;
  front: string;
  back: string;
  box: number;
  dueAt: Date;
  sourceLocator: string | null;
  sourceQuestionId: string | null;
  /** True when the locator names no skill, so the card appears in both skills' lists. */
  unsorted: boolean;
};

/** Cards listed under a skill: its own, plus those whose locator names neither skill. */
function listedUnder(skill: NotebookSkill) {
  const otherPrefix = skill === "listening" ? "CE-%" : "CO-%";
  return or(isNull(tcfNotes.sourceLocator), notLike(tcfNotes.sourceLocator, otherPrefix));
}

/** A skill's non-vocabulary cards by status, plus cards whose locator names no skill. */
export async function listNotesBySkill(
  userId: string,
  skill: NotebookSkill,
  status: "active" | "dismissed",
): Promise<NotebookListItem[]> {
  const rows = await db
    .select({
      noteId: tcfNotes.id,
      kind: tcfNotes.kind,
      front: tcfNotes.front,
      back: tcfNotes.back,
      box: tcfNotes.box,
      dueAt: tcfNotes.dueAt,
      sourceLocator: tcfNotes.sourceLocator,
      sourceQuestionId: tcfNotes.sourceQuestionId,
    })
    .from(tcfNotes)
    .where(
      and(
        eq(tcfNotes.userId, userId),
        eq(tcfNotes.status, status),
        ne(tcfNotes.kind, "vocabulary"),
        listedUnder(skill),
      ),
    )
    .orderBy(status === "active" ? asc(tcfNotes.dueAt) : desc(tcfNotes.createdAt));
  return rows.flatMap((r) =>
    r.kind === "vocabulary" ? [] : [{ ...r, kind: r.kind, unsorted: skillFromLocator(r.sourceLocator) === null }],
  );
}

/** Active non-vocabulary cards listed under a skill — the length of its notebook page's active list. */
export async function countActiveNotesBySkill(userId: string, skill: NotebookSkill): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), ne(tcfNotes.kind, "vocabulary"), listedUnder(skill)));
  return row?.n ?? 0;
}

/** Active non-vocabulary cards. */
export async function countActiveNotes(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.status, "active"), ne(tcfNotes.kind, "vocabulary")));
  return row?.n ?? 0;
}

/** This user's vocabulary card for a lemma in any status, compared like findVocabularyDuplicate; newest first. */
export async function findVocabularyNoteByLemma(
  userId: string,
  lemma: string,
): Promise<{ id: string; point: string; status: TcfNoteStatus } | null> {
  const key = lemma.normalize("NFC").trim().toLowerCase();
  if (!key) return null;
  const [row] = await db
    .select({ id: tcfNotes.id, point: tcfNotes.point, status: tcfNotes.status })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.userId, userId), eq(tcfNotes.kind, "vocabulary"), sql`lower(trim(${tcfNotes.lemma})) = ${key}`))
    .orderBy(desc(tcfNotes.createdAt))
    .limit(1);
  return row ?? null;
}
