import "server-only";

import { and, eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { UserFacingError } from "@/lib/user-error";
import { tcfNotes, tcfNoteStatusEnum, userVocabulary, vocabGapSourceEnum, vocabGapStatusEnum, vocabularyGaps } from "@/lib/db/schema";
import { findVocabularyNoteByLemma } from "./queries";

/** How long after Add to notebook the save can still be undone. */
const UNDO_WINDOW_MS = 10 * 60 * 1000;

const gapSnapshot = z.object({
  id: z.string().uuid(),
  status: z.enum(vocabGapStatusEnum.enumValues),
  box: z.number().int(),
  dueAt: z.string(),
  source: z.enum(vocabGapSourceEnum.enumValues),
});

/**
 * What Add to notebook may change, as it was before the save: the word's saved flag, its gaps and its
 * word record. The look-up history (vocabulary row, alias, occurrence) is kept on undo.
 */
export const notebookUndoSchema = z.object({
  lemma: z.string().min(1).max(200),
  at: z.string(),
  savedAt: z.string().nullable(),
  gaps: z.array(gapSnapshot).max(10),
  note: z.object({ id: z.string().uuid(), status: z.enum(tcfNoteStatusEnum.enumValues), vocabularyGapId: z.string().uuid().nullable() }).nullable(),
});
export type NotebookUndo = z.infer<typeof notebookUndoSchema>;

/** Reads the state an Add to notebook of `lemma` is about to change. */
export async function snapshotBeforeSave(userId: string, lemma: string): Promise<NotebookUndo> {
  const [word] = await db
    .select({ savedAt: userVocabulary.savedAt })
    .from(userVocabulary)
    .where(and(eq(userVocabulary.userId, userId), eq(userVocabulary.lemma, lemma)))
    .limit(1);
  const gaps = await db
    .select({ id: vocabularyGaps.id, status: vocabularyGaps.status, box: vocabularyGaps.box, dueAt: vocabularyGaps.dueAt, source: vocabularyGaps.source })
    .from(vocabularyGaps)
    .where(and(eq(vocabularyGaps.userId, userId), eq(vocabularyGaps.lemma, lemma)));
  const found = await findVocabularyNoteByLemma(userId, lemma);
  const [note] = found
    ? await db
        .select({ id: tcfNotes.id, status: tcfNotes.status, vocabularyGapId: tcfNotes.vocabularyGapId })
        .from(tcfNotes)
        .where(and(eq(tcfNotes.id, found.id), eq(tcfNotes.userId, userId)))
        .limit(1)
    : [];
  return {
    lemma,
    at: new Date().toISOString(),
    savedAt: word?.savedAt?.toISOString() ?? null,
    gaps: gaps.map((g) => ({ ...g, dueAt: g.dueAt.toISOString() })),
    note: note ?? null,
  };
}

/** Puts the saved flag, gaps and word record back as `snapshot` recorded them. */
export async function undoSaveForUser(userId: string, snapshot: NotebookUndo): Promise<void> {
  if (Date.now() - Date.parse(snapshot.at) > UNDO_WINDOW_MS) throw new UserFacingError("UNDO_EXPIRED");
  const { lemma } = snapshot;
  const current = await findVocabularyNoteByLemma(userId, lemma);
  await db.transaction(async (tx) => {
    if (snapshot.note) {
      await tx
        .update(tcfNotes)
        .set({ status: snapshot.note.status, vocabularyGapId: snapshot.note.vocabularyGapId })
        .where(and(eq(tcfNotes.id, snapshot.note.id), eq(tcfNotes.userId, userId)));
    } else if (current) {
      // The save created this record; its reviews go with it (cascade).
      await tx.delete(tcfNotes).where(and(eq(tcfNotes.id, current.id), eq(tcfNotes.userId, userId)));
    }

    const keep = snapshot.gaps.map((g) => g.id);
    await tx
      .delete(vocabularyGaps)
      .where(and(eq(vocabularyGaps.userId, userId), eq(vocabularyGaps.lemma, lemma), ...(keep.length ? [notInArray(vocabularyGaps.id, keep)] : [])));
    for (const g of snapshot.gaps) {
      await tx
        .update(vocabularyGaps)
        .set({ status: g.status, box: g.box, dueAt: new Date(g.dueAt), source: g.source })
        .where(and(eq(vocabularyGaps.id, g.id), eq(vocabularyGaps.userId, userId)));
    }

    await tx
      .update(userVocabulary)
      .set({ savedAt: snapshot.savedAt ? new Date(snapshot.savedAt) : null })
      .where(and(eq(userVocabulary.userId, userId), eq(userVocabulary.lemma, lemma)));
  });
}
