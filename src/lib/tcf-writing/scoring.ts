import "server-only";

import { and, eq, inArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { submissions, tcfWritingAttempts, tcfWritingSets, tcfWritingTasks } from "@/lib/db/schema";
import { scoreWritingSet } from "@/lib/ai/writing-score";
import { attemptReadyToScore, scoreCap } from "./attempt-state";
import type { Tache } from "./constants";
import { nclcForScore } from "./nclc";
import { tcfPromptForAi } from "./writing-task";

/**
 * Score a handed-in mock exam once its three tasks are graded. The status update claims
 * the attempt first, so two callers finishing together never score it twice.
 */
export async function maybeScoreAttempt(userId: string, attemptId: string): Promise<void> {
  const claimed = await db
    .update(tcfWritingAttempts)
    .set({ status: "scoring" })
    .where(
      and(
        eq(tcfWritingAttempts.id, attemptId),
        eq(tcfWritingAttempts.userId, userId),
        inArray(tcfWritingAttempts.status, ["grading", "failed"]),
      ),
    )
    .returning();
  const attempt = claimed[0];
  if (!attempt) return;

  const setStatus = (status: "grading" | "failed" | "done", extra: Partial<typeof tcfWritingAttempts.$inferInsert> = {}) =>
    db.update(tcfWritingAttempts).set({ status, ...extra }).where(eq(tcfWritingAttempts.id, attemptId));

  try {
    const ids = [attempt.submission1Id, attempt.submission2Id, attempt.submission3Id];
    const rows = await db
      .select()
      .from(submissions)
      .where(and(eq(submissions.userId, userId), inArray(submissions.id, ids.filter((id): id is string => id !== null))));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const subs = ids.map((id) => (id ? byId.get(id) ?? null : null));

    const decision = attemptReadyToScore(subs.map((sub) => sub?.feedbackStatus ?? null));
    if (decision === "wait") {
      await setStatus("grading");
      // A task that finished while this call held "scoring" found nothing to claim: look once more.
      const after = await db
        .select({ status: submissions.feedbackStatus })
        .from(submissions)
        .where(and(eq(submissions.userId, userId), inArray(submissions.id, ids.filter((id): id is string => id !== null))));
      if (!after.some((row) => row.status === "pending")) await maybeScoreAttempt(userId, attemptId);
      return;
    }
    if (decision === "failed") return void (await setStatus("failed"));
    if (decision === "empty") {
      return void (await setStatus("done", { score: 0, nclc: nclcForScore(0), scoreReason: "No task was answered.", finishedAt: new Date() }));
    }

    const [set] = attempt.setId ? await db.select().from(tcfWritingSets).where(eq(tcfWritingSets.id, attempt.setId)) : [];
    if (!set) throw new Error(`Set for attempt ${attemptId} not found`);
    const taskIds = [set.task1Id, set.task2Id, set.task3Id];
    const taskRows = await db.select().from(tcfWritingTasks).where(inArray(tcfWritingTasks.id, taskIds));
    const tasks = taskIds.map((id) => taskRows.find((row) => row.id === id)!);

    const { score, reason } = await scoreWritingSet(
      tasks.map((task, i) => ({
        tache: task.tache as Tache,
        prompt: tcfPromptForAi(task),
        text: subs[i]?.contentFr ?? null,
        review: subs[i]?.examReview ?? null,
      })),
    );
    // An empty task earns nothing, whatever the model weighed.
    const capped = Math.min(score, scoreCap(subs.filter((sub) => sub !== null).length));
    await setStatus("done", { score: capped, nclc: nclcForScore(capped), scoreReason: reason, finishedAt: new Date() });
  } catch (err) {
    console.error("[tcf-writing] set scoring failed:", err);
    await setStatus("failed");
  } finally {
    revalidatePath(`/practice/exams/${attemptId}`);
    revalidatePath("/practice/exams");
    revalidatePath("/practice");
  }
}

/** After one submission is re-graded, score the mock exam it belongs to (if any). */
export async function scoreAttemptContaining(userId: string, submissionId: string): Promise<void> {
  const [attempt] = await db
    .select({ id: tcfWritingAttempts.id })
    .from(tcfWritingAttempts)
    .where(
      and(
        eq(tcfWritingAttempts.userId, userId),
        or(
          eq(tcfWritingAttempts.submission1Id, submissionId),
          eq(tcfWritingAttempts.submission2Id, submissionId),
          eq(tcfWritingAttempts.submission3Id, submissionId),
        ),
      ),
    )
    .limit(1);
  if (attempt) await maybeScoreAttempt(userId, attempt.id);
}
