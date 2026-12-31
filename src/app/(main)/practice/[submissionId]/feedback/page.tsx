import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getSubmissionWithFeedback, listRecentSubmissions } from "@/lib/actions/tasks";
import { getRepeatedMistakes } from "@/lib/actions/errors";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import { locateErrorSpan } from "@/lib/feedback/error-span";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import type { FeedbackResult } from "@/lib/ai/feedback";
import { TACHE3_INSTRUCTION } from "@/lib/tcf-writing/constants";
import { TaskDetails } from "./_components/task-details";
import { SourceExcerpt } from "./_components/source-excerpt";
import { TcfTaskExcerpt } from "./_components/tcf-task-excerpt";
import { ExamReviewCard } from "./_components/exam-review-card";
import { SubmissionText } from "./_components/submission-text";
import { ErrorList } from "./_components/error-list";
import { PraiseCard } from "./_components/praise-card";
import { SuggestionsCard } from "./_components/suggestions-card";
import { FeedbackRetry } from "./_components/feedback-retry";
import { FeedbackPending } from "./_components/feedback-pending";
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
  const praise = feedback?.praise ?? [];
  const improvements = feedback?.improvements ?? [];
  // Only once feedback is ready: a pending or failed essay has no errors to compare yet.
  const repeated = feedback === null ? [] : await getRepeatedMistakes(submission.id);
  // Saved without AI (a guest): point at a graded essay instead.
  const membersOnly = feedback === null && submission.feedbackStatus === "members_only";
  const [sample] = membersOnly ? await listRecentSubmissions(1, { graded: true }) : [];

  const safeAttemptId = attemptId && /^[a-zA-Z0-9_-]+$/.test(attemptId) ? attemptId : null;
  const backHref = safeAttemptId
    ? `/practice/exams/${safeAttemptId}`
    : tcfTask
      ? `/tcf/writing/bank?tache=${tcfTask.tache}&q=${tcfTask.id}`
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
      </div>

      {tcfTask ? (
        <TaskDetails
          label={`Tâche ${tcfTask.tache}`}
          preview={tcfTask.tache === 3 ? (tcfTask.title ?? TACHE3_INSTRUCTION) : tcfTask.promptFr}
          lang={tcfTask.tache === 3 && !tcfTask.title ? undefined : "fr"}
        >
          <TcfTaskExcerpt task={tcfTask} />
        </TaskDetails>
      ) : (
        (task || doc) && (
          <TaskDetails label="Task" preview={task?.promptEn ?? doc?.title ?? ""}>
            <SourceExcerpt task={task} doc={doc} />
          </TaskDetails>
        )
      )}

      {/* The essay stays in view beside its errors; the overall comments follow at full width. */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-card lg:sticky lg:top-[calc(var(--site-header-height)+1.5rem)] lg:max-h-[calc(100dvh-var(--site-header-height)-3rem)] lg:overflow-y-auto lg:overscroll-contain">
          <h2 className="text-sm font-semibold">
            Your writing <span className="font-normal tabular-nums text-muted-foreground">· {submission.wordCount} words</span>
          </h2>
          <SubmissionText contentFr={submission.contentFr} errors={feedback ? errors : []} />
        </section>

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
        ) : (
          <ErrorList contentFr={submission.contentFr} errors={errors} repeated={repeated} />
        )}
      </div>

      {feedback && (
        <>
          {submission.examReview && <ExamReviewCard review={submission.examReview} />}
          <div className={cn("grid grid-cols-1 items-start gap-5", praise.length > 0 && improvements.length > 0 && "lg:grid-cols-2")}>
            {praise.length > 0 && <PraiseCard praise={praise} />}
            {improvements.length > 0 && <SuggestionsCard improvements={improvements} />}
          </div>
        </>
      )}
    </div>
  );
}
