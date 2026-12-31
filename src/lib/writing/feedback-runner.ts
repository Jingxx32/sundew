import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  errors,
  submissions,
  tcfWritingTasks,
  userVocabularyAliases,
  vocabularyAliases,
  vocabularyGaps,
  writingTasks,
} from "@/lib/db/schema";
import { generateFeedback, type FeedbackResult } from "@/lib/ai/feedback";
import { countWords } from "@/lib/cefr";
import { categoryOfSubcategory } from "@/lib/taxonomy";
import { ensureEntryForWord, norm, type Dbx } from "@/lib/vocabulary/helpers";
import { upsertGap, gradeGap } from "@/lib/vocabulary/gaps";
import { locateErrorSpan } from "@/lib/feedback/error-span";
import { narrowToChange } from "@/lib/feedback/narrow-error";
import { UserFacingError } from "@/lib/user-error";
import { ESSAY_MAX_CHARS } from "@/lib/writing/essay-limit";
import { TACHE_RULES, type Tache } from "@/lib/tcf-writing/constants";
import { tcfPromptForAi } from "@/lib/tcf-writing/writing-task";

/**
 * The writing feedback pipeline shared by free writing and TCF tasks: save an essay,
 * then generate and store its feedback (with the examiner review on TCF tasks).
 */

/**
 * Re-anchor the LLM's span on `original` (see `locateErrorSpan`). When it can't
 * be found at all, keep the clamped offsets so the error card is not dropped.
 */
function repairSpan(
  content: string,
  original: string,
  start: number,
  end: number,
  context?: string | null,
): { start: number; end: number } {
  const located = locateErrorSpan(content, original, start, end, context);
  if (located) return located;
  console.warn(
    `[feedback] could not locate span for "${original}" — keeping clamped offsets`,
  );
  const clampedStart = Math.max(0, Math.min(content.length, start));
  const clampedEnd = Math.max(clampedStart, Math.min(content.length, end));
  return { start: clampedStart, end: clampedEnd };
}

/** Persist the feedback packet onto a submission and (re)insert its classified errors. */
export async function persistFeedback(
  userId: string,
  submissionId: string,
  content: string,
  feedback: FeedbackResult,
): Promise<void> {
  // The model's category can drift from its leaf (e.g. Articles + determiner_form);
  // labels, drills and the Vocabulary filters below key on the leaf's own category.
  feedback = {
    ...feedback,
    errors: feedback.errors.map((err) => ({ ...err, category: categoryOfSubcategory(err.subcategory) ?? err.category })),
  };

  await db
    .update(submissions)
    .set({
      feedbackJson: feedback,
      estimatedLevel: feedback.overall_level_estimate,
      praise: feedback.praise,
      summaryEn: feedback.summary_en,
      examReview: feedback.exam_review ?? null,
      feedbackStatus: "ready",
    })
    .where(and(eq(submissions.id, submissionId), eq(submissions.userId, userId)));

  // `feedbackJson` keeps the model's own quotes; what the learner sees is cut to the change.
  const shownErrors = feedback.errors.map((err) => {
    const located = repairSpan(content, err.original, err.span.start, err.span.end, err.trigger_context);
    const { original, correction, offset } = narrowToChange(err.original, err.correction);
    // Offsets that could not be located do not point at the quote, so there is nothing to cut.
    if (content.slice(located.start, located.end) !== err.original) return { ...err, span: located };
    const start = located.start + offset;
    return { ...err, original, correction, span: { start, end: start + original.length } };
  });

  if (shownErrors.length > 0) {
    await db.insert(errors).values(
      shownErrors.map((err) => {
        return {
          id: randomUUID(),
          userId,
          submissionId,
          spanStart: err.span.start,
          spanEnd: err.span.end,
          original: err.original,
          correction: err.correction,
          category: err.category,
          subcategory: err.subcategory,
          triggerContext: err.trigger_context,
          explanationEn: err.explanation_en,
          frExamples: err.fr_examples,
          ruleId: err.rule_id,
          microDrill: err.micro_drill,
        };
      }),
    );
  }

  // Vocabulary-category corrections are words the learner failed to produce —
  // feed them into the gap profile (fire-and-forget; feedback must never fail on this).
  try {
    const vocabCorrections = shownErrors
      .filter((err) => err.category === "Vocabulary")
      .map((err) => err.correction.trim())
      // Multi-word corrections are usually rephrasings, not a single learnable item.
      .filter((c) => c.length > 1 && c.split(/\s+/).length <= 3);
    for (const correction of vocabCorrections) {
      const lemma = await ensureEntryForWord(userId, correction);
      if (lemma) {
        await upsertGap({
          userId,
          lemma,
          gapType: "production",
          source: "feedback",
        });
      }
    }
  } catch (err) {
    console.error("[feedback] vocab gap ingest failed:", err);
  }

  // The task's target lemmas are production gaps it was asked to elicit —
  // if the learner actually used one and it wasn't flagged as a vocab error,
  // that's a successful review: advance its Leitner box.
  try {
    const task = await db
      .select({ targetLemmas: writingTasks.targetLemmas })
      .from(submissions)
      .innerJoin(writingTasks, eq(submissions.taskId, writingTasks.id))
      .where(and(eq(submissions.id, submissionId), eq(submissions.userId, userId)))
      .limit(1)
      .then((r) => r[0] ?? null);
    const targetLemmas = (task?.targetLemmas as string[] | null) ?? [];
    if (targetLemmas.length > 0) {
      const flaggedOriginals = feedback.errors
        .filter((err) => err.category === "Vocabulary")
        .map((err) => norm(err.original));
      const normalizedContent = norm(content);
      for (const lemma of targetLemmas) {
        const [personalAliases, globalAliases] = await Promise.all([
          db
            .select({ surface: userVocabularyAliases.surface })
            .from(userVocabularyAliases)
            .where(
              and(
                eq(userVocabularyAliases.userId, userId),
                eq(userVocabularyAliases.lemma, lemma),
              ),
            ),
          db
            .select({ surface: vocabularyAliases.surface })
            .from(vocabularyAliases)
            .where(eq(vocabularyAliases.lemma, lemma)),
        ]);
        const aliasRows = [...personalAliases, ...globalAliases];
        const candidates = [lemma, ...aliasRows.map((r) => r.surface)].map(norm);
        const used = candidates.some((c) => normalizedContent.includes(c));
        const flagged = candidates.some((c) => flaggedOriginals.some((o) => o.includes(c) || c.includes(o)));
        if (!used || flagged) continue;
        const gapRow = (
          await db
            .select({ id: vocabularyGaps.id })
            .from(vocabularyGaps)
            .where(
              and(
                eq(vocabularyGaps.userId, userId),
                eq(vocabularyGaps.lemma, lemma),
                eq(vocabularyGaps.gapType, "production"),
              ),
            )
            .limit(1)
        )[0];
        if (gapRow) await gradeGap(userId, gapRow.id, true, {
          answer: lemma,
          gradingMethod: "writing_feedback",
          requestKey: `feedback-${submissionId}-${gapRow.id}`,
        });
      }
    }
  } catch (err) {
    console.error("[feedback] target-lemma grade-back failed:", err);
  }
}

/** Save an essay as `pending` (feedback to follow) or `members_only` (no AI); returns its id. */
export async function saveSubmission(opts: {
  userId: string;
  taskId: string;
  contentFr: string;
  withAi: boolean;
}, dbx: Dbx = db): Promise<string> {
  if (opts.contentFr.length > ESSAY_MAX_CHARS) throw new UserFacingError("ESSAY_TOO_LONG");
  // NFC-normalise so AI-returned character offsets line up with accented chars
  const normalised = opts.contentFr.normalize("NFC");
  const id = randomUUID();
  await dbx.insert(submissions).values({
    id,
    userId: opts.userId,
    taskId: opts.taskId,
    contentFr: normalised,
    wordCount: countWords(normalised),
    feedbackStatus: opts.withAi ? "pending" : "members_only",
  });
  revalidatePath("/today");
  revalidatePath("/progress");
  return id;
}

/**
 * Generate and store feedback for one submission. Re-entrant: clears errors from a
 * partial earlier run. On failure the submission is marked `failed`; returns success.
 */
export async function runFeedback(userId: string, submissionId: string): Promise<boolean> {
  try {
    const submission = await db
      .select()
      .from(submissions)
      .where(and(eq(submissions.id, submissionId), eq(submissions.userId, userId)))
      .limit(1)
      .then((r) => r[0] ?? null);
    if (!submission) throw new Error(`Submission ${submissionId} not found`);
    const task = await db
      .select()
      .from(writingTasks)
      .where(and(eq(writingTasks.id, submission.taskId), eq(writingTasks.userId, userId)))
      .limit(1)
      .then((r) => r[0] ?? null);
    if (!task) throw new Error(`Task ${submission.taskId} not found`);
    const tcfTask = task.tcfWritingTaskId
      ? await db
          .select()
          .from(tcfWritingTasks)
          .where(eq(tcfWritingTasks.id, task.tcfWritingTaskId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : null;

    const feedback = tcfTask
      ? await generateFeedback(tcfPromptForAi(tcfTask), [], [], "B2", submission.contentFr, {
          tache: tcfTask.tache as Tache,
          minWords: TACHE_RULES[tcfTask.tache as Tache].minWords,
          maxWords: TACHE_RULES[tcfTask.tache as Tache].maxWords,
          wordCount: submission.wordCount,
        })
      : await generateFeedback(
          task.promptEn,
          (task.targetWords as string[]) ?? [],
          (task.targetGrammar as string[]) ?? [],
          task.difficulty ?? "B1",
          submission.contentFr,
        );
    await db.delete(errors).where(and(eq(errors.submissionId, submissionId), eq(errors.userId, userId)));
    await persistFeedback(userId, submissionId, submission.contentFr, feedback);
    return true;
  } catch (err) {
    console.error("Feedback generation failed:", err);
    await db
      .update(submissions)
      .set({ feedbackStatus: "failed" })
      .where(and(eq(submissions.id, submissionId), eq(submissions.userId, userId)));
    return false;
  } finally {
    revalidatePath(`/practice/${submissionId}/feedback`);
  }
}
