"use server";

import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { gradeGapInTransaction } from "@/lib/vocabulary/gaps";
import { chooseVariant, gradeFill, hintFor, spreadSharedSentences, type ClozeVariant } from "@/lib/vocabulary/word-cloze";
import {
  attemptCounts,
  fillMissingCache,
  hasMetSentence,
  loadClozeSources,
  resolveVariant,
  type ClozeSource,
} from "@/lib/vocabulary/word-cloze-cards";
import {
  userVocabulary,
  vocabularyGaps,
  type VocabGapType,
  type VocabGapStatus,
} from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/session";

/* ------------------------------------------------------------------ */
/*  Review queue                                                        */
/* ------------------------------------------------------------------ */

export type GapReviewCard = {
  /** One gap, or a word's Unknown and To reuse gaps together (one answer grades both). */
  gapIds: string[];
  mode: "meaning" | "listening";
  typeLabel: "Unknown" | "Misheard" | "To reuse";
  lemma: string;
  box: number;
  variant: ClozeVariant;
  /** The sentence with its blank; null for a word never met in a sentence (gloss only). */
  sentence: string | null;
  /** English context: the sentence's translation, or the word's gloss. Listening cards show it only after answering. */
  en: string;
  /** Listening cards: the whole sentence (or the word) to read aloud. */
  spoken: string | null;
  hint: string;
  /** Cards sharing this are kept apart in the deck. */
  sentenceKey: string | null;
};

export type GapReviewResult = {
  correct: boolean;
  accentOnly: boolean;
  otherForm: boolean;
  expected: string;
  lemma: string;
  gloss: string;
  wrongWord: boolean;
  metIn: string | null;
  original: string | null;
  en: string | null;
  box: number;
  status: VocabGapStatus;
};

export type GapQueue = "review" | "new";

/**
 * The caller's due gaps in one queue. A word is new until one of its gaps has been graded;
 * after that every gap of the word belongs to review, so one card never sits in both.
 */
function dueGapsIn(queue: GapQueue, userId: string) {
  const studied = sql`exists (select 1 from ${vocabularyGaps} studied where studied.user_id = ${vocabularyGaps.userId} and studied.lemma = ${vocabularyGaps.lemma} and studied.last_reviewed_at is not null)`;
  return and(
    eq(vocabularyGaps.userId, userId),
    eq(vocabularyGaps.status, "active"),
    lte(vocabularyGaps.dueAt, new Date()),
    sql`${userVocabulary.translation} is not null`,
    queue === "new" ? sql`not ${studied}` : studied,
  );
}

async function countGaps(queue: GapQueue): Promise<number> {
  const user = await requireUser();
  const row = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(vocabularyGaps)
    .innerJoin(
      userVocabulary,
      and(
        eq(vocabularyGaps.userId, userVocabulary.userId),
        eq(vocabularyGaps.lemma, userVocabulary.lemma),
      ),
    )
    .where(dueGapsIn(queue, user.id))
    .then((rows) => rows[0]);
  return Number(row?.count ?? 0);
}

/** Words studied before that are due again. */
export async function getDueGapCount(): Promise<number> {
  return countGaps("review");
}

/** Looked-up words never studied yet. */
export async function getNewGapCount(): Promise<number> {
  return countGaps("new");
}

type DueGap = { gapId: string; lemma: string; gapType: VocabGapType; box: number };

/** Due gaps grouped into cards: a word's Unknown and To reuse gaps share one meaning card. */
function groupDueGaps(rows: DueGap[]): { mode: GapReviewCard["mode"]; gaps: DueGap[] }[] {
  const groups: { mode: GapReviewCard["mode"]; gaps: DueGap[] }[] = [];
  const meaningByLemma = new Map<string, DueGap[]>();
  for (const r of rows) {
    if (r.gapType === "listening") {
      groups.push({ mode: "listening", gaps: [r] });
      continue;
    }
    const existing = meaningByLemma.get(r.lemma);
    if (existing) {
      existing.push(r);
      continue;
    }
    const gaps = [r];
    meaningByLemma.set(r.lemma, gaps);
    groups.push({ mode: "meaning", gaps });
  }
  // Unknown first, so its attempts choose the sentence and its box is the one shown.
  for (const g of groups) g.gaps.sort((a, b) => (a.gapType === "recognition" ? -1 : b.gapType === "recognition" ? 1 : 0));
  return groups;
}

function cardVariant(source: ClozeSource, attempts: number): ClozeVariant {
  return chooseVariant({
    attempts,
    hasMet: hasMetSentence(source),
    examples: source.examples.length,
    sameWord: source.cache?.sameWord ?? null,
  });
}

/**
 * One queue's word cards as fill-in-the-blank. Words met in a sentence that has no English yet are
 * translated first, in one AI call (members and admins; others get the fallbacks).
 */
export async function getDueGapCards(queue: GapQueue = "review", limit = 20): Promise<GapReviewCard[]> {
  const user = await requireUser();
  const rows = await db
    .select({ gapId: vocabularyGaps.id, lemma: vocabularyGaps.lemma, gapType: vocabularyGaps.gapType, box: vocabularyGaps.box })
    .from(vocabularyGaps)
    .innerJoin(
      userVocabulary,
      and(eq(vocabularyGaps.userId, userVocabulary.userId), eq(vocabularyGaps.lemma, userVocabulary.lemma)),
    )
    .where(dueGapsIn(queue, user.id))
    .orderBy(asc(vocabularyGaps.dueAt))
    .limit(limit);
  if (rows.length === 0) return [];

  const sources = await loadClozeSources(user.id, [...new Set(rows.map((r) => r.lemma))]);
  await fillMissingCache(user, sources);
  const attempts = await attemptCounts(user.id, rows.map((r) => r.gapId));

  const cards: GapReviewCard[] = [];
  for (const { mode, gaps } of groupDueGaps(rows)) {
    const lead = gaps[0];
    const source = sources.get(lead.lemma);
    if (!source) continue;
    const variant = cardVariant(source, attempts.get(lead.gapId) ?? 0);
    const card = resolveVariant(source, variant);
    if (!card) continue;
    cards.push({
      gapIds: gaps.map((g) => g.gapId),
      mode,
      typeLabel: TYPE_LABELS[lead.gapType],
      lemma: lead.lemma,
      box: lead.box,
      variant,
      sentence: card.blanked,
      en: card.en,
      spoken: mode === "listening" ? (card.full ?? source.lemma) : null,
      hint: hintFor(card.expected),
      sentenceKey: card.full?.toLocaleLowerCase("fr") ?? null,
    });
  }
  return spreadSharedSentences(cards, (c) => c.sentenceKey);
}

const TYPE_LABELS: Record<VocabGapType, GapReviewCard["typeLabel"]> = {
  recognition: "Unknown",
  listening: "Misheard",
  production: "To reuse",
};

function parseVariant(v: unknown): ClozeVariant | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  if (r.kind === "met" || r.kind === "gloss") return { kind: r.kind };
  if (r.kind === "example" && Number.isInteger(r.index) && (r.index as number) >= 0 && (r.index as number) < 100) {
    return { kind: "example", index: r.index as number };
  }
  return null;
}

/**
 * Grades a typed answer (an empty one is "I don't know") for the sentence the card showed.
 * Each gap of the card is graded once, with its own request key. A hinted correct answer
 * keeps the box and comes back tomorrow.
 */
export async function gradeGapReview(input: {
  gapIds: string[];
  variant: ClozeVariant;
  answer: string;
  hinted: boolean;
  requestKey: string;
}): Promise<GapReviewResult> {
  const user = await requireUser();
  const { gapIds, answer, hinted, requestKey } = input;
  const variant = parseVariant(input.variant);
  if (
    !variant ||
    !Array.isArray(gapIds) || gapIds.length < 1 || gapIds.length > 2 || !gapIds.every((id) => typeof id === "string") ||
    typeof answer !== "string" || answer.length > 200 || typeof hinted !== "boolean" ||
    typeof requestKey !== "string" || !/^[a-zA-Z0-9-]{12,100}$/.test(requestKey)
  ) {
    throw new Error("Invalid review answer");
  }
  const gaps = await db
    .select({ id: vocabularyGaps.id, lemma: vocabularyGaps.lemma })
    .from(vocabularyGaps)
    .where(and(eq(vocabularyGaps.userId, user.id), inArray(vocabularyGaps.id, gapIds)));
  const lemma = gaps[0]?.lemma;
  if (gaps.length !== gapIds.length || !lemma || gaps.some((g) => g.lemma !== lemma)) throw new Error("Review card is unavailable");
  const source = (await loadClozeSources(user.id, [lemma])).get(lemma);
  const card = source ? resolveVariant(source, variant) : null;
  if (!source || !card) throw new Error("Review card is unavailable");

  const verdict = gradeFill(answer, card.expected, card.alsoAccept);
  const gradingMethod = hinted && verdict.correct ? "objective_hint" : "objective";
  const results = await db.transaction(async (tx) => {
    const out = [];
    for (const gapId of gapIds) {
      out.push(await gradeGapInTransaction(tx, user.id, gapId, verdict.correct, { answer, gradingMethod, requestKey: `${requestKey}:${gapId}` }));
    }
    return out;
  });
  revalidatePath("/vocabulary/review");
  revalidatePath("/review");
  revalidatePath("/today");
  return {
    ...verdict,
    expected: card.expected,
    lemma: source.lemma,
    gloss: card.revealGloss,
    wrongWord: card.wrongWord,
    metIn: source.metIn,
    original: card.original,
    en: card.full ? card.en : null,
    box: results[0].box,
    status: results[0].status,
  };
}

/** Set a gap's status. Setting `active` also resets box/dueAt (used by the
 *  management list's "Réactiver" on a dismissed/mastered row). */
export async function setGapStatus(gapId: string, status: VocabGapStatus): Promise<void> {
  const user = await requireUser();
  if (status === "active") {
    await db
      .update(vocabularyGaps)
      .set({ status: "active", box: 1, dueAt: new Date() })
      .where(and(eq(vocabularyGaps.id, gapId), eq(vocabularyGaps.userId, user.id)));
  } else {
    await db
      .update(vocabularyGaps)
      .set({ status })
      .where(and(eq(vocabularyGaps.id, gapId), eq(vocabularyGaps.userId, user.id)));
  }
  revalidatePath("/vocabulary/review");
  revalidatePath("/review");
  revalidatePath("/today");
}

/** Change a gap's type. If a row for (lemma, newType) already exists, the
 *  current row is dropped (merge) rather than creating a duplicate. */
export async function changeGapType(gapId: string, gapType: VocabGapType): Promise<void> {
  const user = await requireUser();
  const current = (
    await db
      .select()
      .from(vocabularyGaps)
      .where(and(eq(vocabularyGaps.id, gapId), eq(vocabularyGaps.userId, user.id)))
      .limit(1)
  )[0];
  if (!current) return;

  const existing = (
    await db
      .select()
      .from(vocabularyGaps)
      .where(
        and(
          eq(vocabularyGaps.userId, user.id),
          eq(vocabularyGaps.lemma, current.lemma),
          eq(vocabularyGaps.gapType, gapType),
        ),
      )
      .limit(1)
  )[0];

  if (existing) {
    await db
      .delete(vocabularyGaps)
      .where(and(eq(vocabularyGaps.id, gapId), eq(vocabularyGaps.userId, user.id)));
  } else {
    await db
      .update(vocabularyGaps)
      .set({ gapType })
      .where(and(eq(vocabularyGaps.id, gapId), eq(vocabularyGaps.userId, user.id)));
  }
  revalidatePath("/vocabulary/review");
}

export type GapListRow = {
  gapId: string;
  lemma: string;
  translation: string | null;
  gapType: VocabGapType;
  status: VocabGapStatus;
  box: number;
  dueAt: Date;
};

export async function listGaps(): Promise<GapListRow[]> {
  const user = await requireUser();
  const rows = await db
    .select({
      gapId: vocabularyGaps.id,
      lemma: vocabularyGaps.lemma,
      translation: userVocabulary.translation,
      gapType: vocabularyGaps.gapType,
      status: vocabularyGaps.status,
      box: vocabularyGaps.box,
      dueAt: vocabularyGaps.dueAt,
    })
    .from(vocabularyGaps)
    .innerJoin(
      userVocabulary,
      and(
        eq(vocabularyGaps.userId, userVocabulary.userId),
        eq(vocabularyGaps.lemma, userVocabulary.lemma),
      ),
    )
    .where(eq(vocabularyGaps.userId, user.id))
    .orderBy(sql`case when ${vocabularyGaps.status} != 'dismissed' then 0 else 1 end`, asc(vocabularyGaps.dueAt));
  return rows;
}

/** Top production gaps for task injection: lowest box first, then oldest. */
export async function getProductionGapLemmas(limit = 5): Promise<string[]> {
  const user = await requireUser();
  const rows = await db
    .select({ lemma: vocabularyGaps.lemma })
    .from(vocabularyGaps)
    .where(
      and(
        eq(vocabularyGaps.userId, user.id),
        eq(vocabularyGaps.status, "active"),
        eq(vocabularyGaps.gapType, "production"),
      ),
    )
    .orderBy(asc(vocabularyGaps.box), asc(vocabularyGaps.createdAt))
    .limit(limit);
  return rows.map((r) => r.lemma);
}
