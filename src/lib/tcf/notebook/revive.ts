import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tcfNotes, vocabularyGaps } from "@/lib/db/schema";
import { upsertGap } from "@/lib/vocabulary/gaps";

/**
 * Puts a dismissed or mastered card back into review. A word card from the dictionary is scheduled
 * through its gap, so the gap is refreshed (or recreated and relinked) instead. Callers check access and
 * revalidate.
 */
export async function reviveNoteForUser(userId: string, noteId: string): Promise<void> {
  const [note] = await db
    .select({
      id: tcfNotes.id,
      kind: tcfNotes.kind,
      lemma: tcfNotes.lemma,
      byEar: tcfNotes.byEar,
      vocabularyGapId: tcfNotes.vocabularyGapId,
      sourceMessageId: tcfNotes.sourceMessageId,
    })
    .from(tcfNotes)
    .where(and(eq(tcfNotes.id, noteId), eq(tcfNotes.userId, userId)))
    .limit(1);
  if (!note) return;
  // A tutor word record is reviewed in the notebook, like every other kind (IN_NOTEBOOK_REVIEW).
  const viaWordReview = note.kind === "vocabulary" && note.sourceMessageId === null;

  const [gap] =
    viaWordReview && note.vocabularyGapId
      ? await db
          .select({ lemma: vocabularyGaps.lemma, gapType: vocabularyGaps.gapType })
          .from(vocabularyGaps)
          .where(and(eq(vocabularyGaps.id, note.vocabularyGapId), eq(vocabularyGaps.userId, userId)))
          .limit(1)
      : [];
  if (gap) {
    await upsertGap({ userId, lemma: gap.lemma, gapType: gap.gapType, source: "tutor" });
    await db
      .update(tcfNotes)
      .set({ status: "active" })
      .where(and(eq(tcfNotes.id, note.id), eq(tcfNotes.userId, userId)));
  } else if (viaWordReview && note.lemma) {
    // The gap was deleted or merged: recreate it and relink the note.
    const gapType = note.byEar ? "listening" : "recognition";
    await upsertGap({ userId, lemma: note.lemma, gapType, source: "tutor" });
    const [fresh] = await db
      .select({ id: vocabularyGaps.id })
      .from(vocabularyGaps)
      .where(and(eq(vocabularyGaps.userId, userId), eq(vocabularyGaps.lemma, note.lemma), eq(vocabularyGaps.gapType, gapType)))
      .limit(1);
    await db
      .update(tcfNotes)
      .set({ vocabularyGapId: fresh?.id ?? null, status: "active" })
      .where(and(eq(tcfNotes.id, note.id), eq(tcfNotes.userId, userId)));
  } else {
    await db
      .update(tcfNotes)
      .set({ status: "active", box: 1, dueAt: new Date() })
      .where(and(eq(tcfNotes.id, note.id), eq(tcfNotes.userId, userId)));
  }
}
