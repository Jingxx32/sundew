import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ChevronLeft } from "lucide-react";
import { getSubmissionWithFeedback, listRecentSubmissions } from "@/lib/actions/tasks";
import { getRepeatedMistakes } from "@/lib/actions/errors";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import { locateErrorSpan } from "@/lib/feedback/error-span";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import type { FeedbackResult } from "@/lib/ai/feedback";
import { SourceExcerpt } from "./_components/source-excerpt";
import { TcfTaskExcerpt } from "./_components/tcf-task-excerpt";
import { ExamReviewCard } from "./_components/exam-review-card";
import { SubmissionText } from "./_components/submission-text";
import { FeedbackPanel } from "./_components/feedback-panel";
import { FeedbackRetry } from "./_components/feedback-retry";
import { FeedbackPending } from "./_components/feedback-pending";
import { RepeatedMistakesCard } from "./_components/repeated-mistakes-card";
import { MembersOnlyFeedback } from "./_components/members-only-feedback";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Writing feedback" };

export default async function FeedbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ submissionId: string }>;
  searchParams: Promise<{ attemptId?: string }>;
}) {
  const [{ submissionId }, { attemptId }] = await Promise.all([params, searchParams]);
  const data = await getSubmissionWithFeedback(submissionId);
  if (!data) notFound();

  const { submission, task, doc, tcfTask, errors: rawErrors } = data;
  // Order errors sequentially by where they appear in the essay so superscripts read 1..N top-to-bottom.
  const errors = [...rawErrors]
    .map((err, idx) => ({
      err,
      idx,
      start:
        locateErrorSpan(submission.contentFr, err.original, err.spanStart, err.spanEnd, err.triggerContext)?.start ??
        err.spanStart ??
        Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.start - b.start || a.idx - b.idx)
    .map((x) => x.err);

  const feedback = submission.feedbackJson as FeedbackResult | null;
  const level = (submission.estimatedLevel ?? "B1") as CefrLevel;
  // Only once feedback is ready: a pending or failed essay has no errors to compare yet.
  const repeated = feedback === null ? [] : await getRepeatedMistakes(submission.id);
  // Saved without AI (a guest): point at a graded essay instead.
  const membersOnly = feedback === null && submission.feedbackStatus === "members_only";
  const [sample] = membersOnly ? await listRecentSubmissions(1, { graded: true }) : [];

  const safeAttemptId = attemptId && /^[a-zA-Z0-9_-]+$/.test(attemptId) ? attemptId : null;
  const backHref = safeAttemptId
    ? `/practice/exams/${safeAttemptId}`
    : tcfTask
      ? `/tcf/writing/bank?tache=${tcfTask.tache}&task=${tcfTask.id}`
      : "/practice";
  const backLabel = safeAttemptId
    ? "Mock exam result"
    : tcfTask
      ? `Tâche ${tcfTask.tache} bank`
      : "Writing";

  return (
    <div className="mx-auto max-w-[1180px] space-y-6 px-5 py-8 sm:px-10 sm:py-12">
      {/* Page header */}
      <div className="space-y-2.5">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1 rounded text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-bold tracking-[-0.025em] sm:text-[34px]">Feedback</h1>
          {submission.estimatedLevel && (
            <Chip className={cn(CEFR_CHIP_CLASSES[level])}>{submission.estimatedLevel}</Chip>
          )}
        </div>

        {submission.summaryEn && (
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {submission.summaryEn}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {tcfTask ? (
            <>
              <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="font-medium text-foreground">TCF · Tâche {tcfTask.tache}</span>
              <span className="text-border" aria-hidden="true">·</span>
            </>
          ) : doc ? (
            <>
              <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="font-medium uppercase tracking-wider">From</span>
              <span className="font-medium text-foreground">{doc.title}</span>
              <span className="text-border" aria-hidden="true">·</span>
            </>
          ) : null}
          <span className="tabular-nums">{submission.wordCount} words</span>
        </div>
      </div>

      {repeated.length > 0 && <RepeatedMistakesCard items={repeated} />}

      {/* Three-column layout: prompt/source | submission | feedback. Below xl the prompt/source spans the top. */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[260px_minmax(0,1fr)_360px]">
        <div className="lg:col-span-2 xl:col-span-1">
          {tcfTask ? <TcfTaskExcerpt task={tcfTask} /> : <SourceExcerpt task={task} doc={doc} />}
        </div>

        <div className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-card lg:sticky lg:top-[calc(var(--site-header-height)+1.5rem)] lg:max-h-[calc(100dvh-var(--site-header-height)-3rem)] lg:overflow-y-auto lg:overscroll-contain">
          <div className="text-xs font-semibold text-accent">Your Writing</div>
          <SubmissionText contentFr={submission.contentFr} errors={feedback ? errors : []} />
        </div>

        {membersOnly ? (
          <MembersOnlyFeedback sampleHref={sample ? `/practice/${sample.id}/feedback` : null} />
        ) : feedback === null ? (
          submission.feedbackStatus === "pending" ? (
            <FeedbackPending
              submissionId={submission.id}
              submittedAtMs={submission.submittedAt.getTime()}
            />
          ) : (
            <FeedbackRetry submissionId={submission.id} />
          )
        ) : submission.examReview ? (
          <div className="space-y-5">
            <ExamReviewCard review={submission.examReview} />
            <FeedbackPanel feedback={feedback} errors={errors} />
          </div>
        ) : (
          <FeedbackPanel feedback={feedback} errors={errors} />
        )}
      </div>
    </div>
  );
}
