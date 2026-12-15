import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { getSubmissionWithFeedback, listRecentSubmissions } from "@/lib/actions/tasks";
import { getRepeatedMistakes } from "@/lib/actions/errors";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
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
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const { submissionId } = await params;
  const data = await getSubmissionWithFeedback(submissionId);
  if (!data) notFound();

  const { submission, doc, tcfTask, errors } = data;
  const feedback = submission.feedbackJson as FeedbackResult | null;
  const level = (submission.estimatedLevel ?? "B1") as CefrLevel;
  // Only once feedback is ready: a pending or failed essay has no errors to compare yet.
  const repeated = feedback === null ? [] : await getRepeatedMistakes(submission.id);
  // Saved without AI (a guest): point at a graded essay instead.
  const membersOnly = feedback === null && submission.feedbackStatus === "members_only";
  const [sample] = membersOnly ? await listRecentSubmissions(1, { graded: true }) : [];

  return (
    <div className="px-6 py-8 space-y-6">
      {/* Page header */}
      <div className="max-w-[1200px] mx-auto space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-semibold tracking-[-0.025em]">Feedback</h1>
          {submission.estimatedLevel && (
            <Chip className={cn(CEFR_CHIP_CLASSES[level])}>{submission.estimatedLevel}</Chip>
          )}
        </div>

        {submission.summaryEn && (
          <p className="text-muted-foreground text-sm leading-relaxed max-w-2xl">
            {submission.summaryEn}
          </p>
        )}

        <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
          {tcfTask ? (
            <>
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="font-medium text-foreground">TCF · Tâche {tcfTask.tache}</span>
              <span className="text-border">·</span>
            </>
          ) : doc && (
            <>
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="uppercase tracking-wider font-medium">From</span>
              <span className="font-medium text-foreground">{doc.title}</span>
              <span className="text-border">·</span>
            </>
          )}
          <span>{submission.wordCount} words</span>
        </div>
      </div>

      {membersOnly ? (
        <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
          <div className="bg-surface rounded-2xl shadow-card p-6 space-y-4">
            <div className="text-xs font-semibold text-accent">
              Your Writing
            </div>
            <SubmissionText contentFr={submission.contentFr} errors={[]} />
          </div>
          <MembersOnlyFeedback sampleHref={sample ? `/practice/${sample.id}/feedback` : null} />
        </div>
      ) : feedback === null ? (
        submission.feedbackStatus === "pending" ? (
          /* Generating in the background — polls, and self-converts to the
             retry card once the pending state goes stale (dead after() job). */
          <FeedbackPending
            submissionId={submission.id}
            submittedAtMs={submission.submittedAt.getTime()}
          />
        ) : (
          /* Generation failed — writing is saved; offer a retry */
          <FeedbackRetry submissionId={submission.id} />
        )
      ) : (
        <>
          {repeated.length > 0 && (
            <div className="max-w-[1200px] mx-auto">
              <RepeatedMistakesCard items={repeated} />
            </div>
          )}
          {/* Three-column layout: source | submission | feedback. Below xl the sidebar
             leaves too little width for three, so the source spans the top instead. */}
          <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[260px_minmax(0,1fr)_360px] gap-5 items-start">
            {/* Left — collapsible source excerpt */}
            <div className="lg:col-span-2 xl:col-span-1">
              {tcfTask ? <TcfTaskExcerpt task={tcfTask} /> : <SourceExcerpt doc={doc} />}
            </div>

            {/* Centre — submission with inline error highlights */}
            <div className="bg-surface rounded-2xl shadow-card p-6 space-y-4">
              <div className="text-xs font-semibold text-accent">
                Your Writing
              </div>
              <SubmissionText contentFr={submission.contentFr} errors={errors} />
            </div>

            {/* Right — feedback panel: praise → errors → improvements */}
            {submission.examReview ? (
              <div className="space-y-5">
                <ExamReviewCard review={submission.examReview} />
                <FeedbackPanel feedback={feedback} errors={errors} />
              </div>
            ) : (
              <FeedbackPanel feedback={feedback} errors={errors} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
