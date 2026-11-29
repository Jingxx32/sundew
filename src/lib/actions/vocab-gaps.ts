"use server";

import { and, asc, eq, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { resolveLookup } from "@/lib/actions/vocabulary";
import { upsertGap, gradeGap } from "@/lib/vocabulary/gaps";
import {
  userVocabulary,
  vocabularyGaps,
  type VocabGapType,
  type VocabGapStatus,
} from "@/lib/db/schema";
import { AuthenticationError, requireUser } from "@/lib/auth/session";
import { assertTcfQuestionsInScope, requireTcfPractice } from "@/lib/access/tcf-guard";

/** Manual gap marking from a TCF question. Creates the entry (cache-first lookup),
 *  the occurrence, and the gap row. */
export async function markTcfVocabGap(input: {
  surface: string;
  sentenceContext: string;
  tcfQuestionId: string;
  gapType: VocabGapType;
}): Promise<void> {
  // No AI here for guests: resolveLookup serves them cached or sample entries only.
  const { user, sampleOnly } = await requireTcfPractice();
  await assertTcfQuestionsInScope(sampleOnly, [input.tcfQuestionId]);
  const outcome = await resolveLookup(input.surface, input.sentenceContext, {
    type: "tcf",
    tcfQuestionId: input.tcfQuestionId,
  });
  if (outcome.status !== "ok") throw new AuthenticationError("FEATURE_LOCKED");
  await upsertGap({ userId: user.id, lemma: outcome.lemma, gapType: input.gapType, source: "manual" });
}

/* ------------------------------------------------------------------ */
/*  Review queue                                                        */
/* ------------------------------------------------------------------ */

export type GapReviewCard = {
  gapId: string;
  lemma: string;
  surface: string;
  gapType: VocabGapType;
  box: number;
  translation: string;
  sentenceContext: string | null;
  examples: string[];
  /** recognition: 4 translations; listening: 4 lemmas; production: [] */
  choices: string[];
  /** -1 for production (free-text, no fixed choice set) */
  answerIndex: number;
};

export async function getDueGapCount(): Promise<number> {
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
    .where(
      and(
        eq(vocabularyGaps.userId, user.id),
        eq(vocabularyGaps.status, "active"),
        lte(vocabularyGaps.dueAt, new Date()),
        sql`${userVocabulary.translation} is not null`,
      ),
    )
    .then((rows) => rows[0]);
  return Number(row?.count ?? 0);
}

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map(([, v]) => v);

export async function getDueGapCards(limit = 20): Promise<GapReviewCard[]> {
  const user = await requireUser();
  const rows = await db
    .select({
      gapId: vocabularyGaps.id,
      lemma: vocabularyGaps.lemma,
      gapType: vocabularyGaps.gapType,
      box: vocabularyGaps.box,
      surface: userVocabulary.surface,
      translation: userVocabulary.translation,
      sentenceContext: userVocabulary.sentenceContext,
      inContext: userVocabulary.inContext,
      examples: userVocabulary.examples,
    })
    .from(vocabularyGaps)
    .innerJoin(
      userVocabulary,
      and(
        eq(vocabularyGaps.userId, userVocabulary.userId),
        eq(vocabularyGaps.lemma, userVocabulary.lemma),
      ),
    )
    .where(
      and(
        eq(vocabularyGaps.userId, user.id),
        eq(vocabularyGaps.status, "active"),
        lte(vocabularyGaps.dueAt, new Date()),
      ),
    )
    .orderBy(asc(vocabularyGaps.dueAt))
    .limit(limit);

  // Distractor pool: 30 random other entries with a translation.
  const pool = await db
    .select({ lemma: userVocabulary.lemma, translation: userVocabulary.translation })
    .from(userVocabulary)
    .where(
      and(eq(userVocabulary.userId, user.id), sql`${userVocabulary.translation} is not null`),
    )
    .orderBy(sql`random()`)
    .limit(30);

  return rows
    .filter((r) => r.translation) // a card without a translation can't be graded
    .map((r) => {
      const others = pool.filter((p) => p.lemma !== r.lemma);
      const base = {
        gapId: r.gapId,
        lemma: r.lemma,
        surface: r.surface,
        gapType: r.gapType,
        box: r.box,
        translation: r.translation!,
        sentenceContext: r.sentenceContext ?? r.inContext,
        examples: (r.examples as string[]) ?? [],
      };
      if (r.gapType === "production") {
        return { ...base, choices: [], answerIndex: -1 };
      }
      const distractors = shuffle(others).slice(0, 3);
      const options =
        r.gapType === "recognition"
          ? [r.translation!, ...distractors.map((d) => d.translation!)]
          : [r.lemma, ...distractors.map((d) => d.lemma)]; // listening: pick the word you heard
      const order = shuffle(options.map((_, i) => i));
      return { ...base, choices: order.map((i) => options[i]), answerIndex: order.indexOf(0) };
    });
}

export async function gradeGapReview(gapId: string, answer: string, requestKey: string): Promise<{ box: number; status: VocabGapStatus; correct: boolean }> {
  const user = await requireUser();
  if (typeof answer !== "string" || answer.length > 200 ||
      typeof requestKey !== "string" || !/^[a-zA-Z0-9-]{12,100}$/.test(requestKey)) throw new Error("Invalid review answer");
  const [row] = await db.select({ gapType: vocabularyGaps.gapType, lemma: vocabularyGaps.lemma,
    translation: userVocabulary.translation, surface: userVocabulary.surface })
    .from(vocabularyGaps).innerJoin(userVocabulary, and(
      eq(vocabularyGaps.userId, userVocabulary.userId), eq(vocabularyGaps.lemma, userVocabulary.lemma),
    )).where(and(eq(vocabularyGaps.id, gapId), eq(vocabularyGaps.userId, user.id))).limit(1);
  if (!row || !row.translation) throw new Error("Review card is unavailable");
  const normalized = (value: string) => value.normalize("NFC").trim().toLocaleLowerCase("fr");
  const correct = row.gapType === "recognition" ? normalized(answer) === normalized(row.translation)
    : row.gapType === "listening" ? normalized(answer) === normalized(row.lemma)
    : normalized(answer) === normalized(row.lemma) || normalized(answer) === normalized(row.surface);
  const result = await gradeGap(user.id, gapId, correct, { answer, gradingMethod: "objective", requestKey });
  revalidatePath("/vocabulary/review");
  revalidatePath("/review");
  revalidatePath("/today");
  return result;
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
