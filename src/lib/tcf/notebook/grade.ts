import "server-only";

import { and, eq } from "drizzle-orm";
import { tcfNoteReviews, tcfNotes, type TcfGeneratedReviewItem } from "@/lib/db/schema";
import type { Dbx } from "@/lib/vocabulary/helpers";
import { leitnerAfter, leitnerAfterHint } from "@/lib/vocabulary/leitner";

/**
 * Moves one notebook card along its Leitner steps and logs the review. `keepBox`: a correct answer
 * given after a hint. The caller has locked the row and checked that it is active and due.
 */
export async function saveNoteReview(
  tx: Dbx,
  note: Pick<typeof tcfNotes.$inferSelect, "id" | "userId" | "box" | "dueAt">,
  review: { correct: boolean; keepBox: boolean; generated: TcfGeneratedReviewItem | null; chosen: number | null },
  now: Date,
): Promise<{ box: number; status: "active" | "mastered"; dueAt: Date }> {
  const next = review.keepBox ? leitnerAfterHint(note.box, now) : leitnerAfter(note.box, review.correct, now);
  const dueAt = next.dueAt ?? note.dueAt;
  await tx
    .update(tcfNotes)
    .set({ box: next.box, status: next.status, dueAt, lastReviewedAt: now })
    .where(and(eq(tcfNotes.id, note.id), eq(tcfNotes.userId, note.userId)));
  await tx.insert(tcfNoteReviews).values({
    userId: note.userId,
    noteId: note.id,
    generated: review.generated,
    chosen: review.chosen,
    correct: review.correct,
    boxBefore: note.box,
    boxAfter: next.box,
    createdAt: now,
  });
  return { box: next.box, status: next.status, dueAt };
}
