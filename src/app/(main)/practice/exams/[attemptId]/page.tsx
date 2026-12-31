import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { getWritingExamResult } from "@/lib/actions/tcf-writing";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { EXAM_CRITERIA, EXAM_CRITERION_LABELS } from "@/lib/ai/feedback";
import { SCORE_LABEL, formatMonth } from "@/lib/tcf-writing/constants";
import { Chip } from "@/components/ui/chip";
import { MembersOnlyNote } from "@/components/members-only-note";
import { ResultPoller } from "./_components/result-poller";
import { RetryGradingButton } from "./_components/retry-grading-button";

export const metadata: Metadata = { title: "Mock exam result" };

/** One mock exam run: the set score and NCLC, then each task's examiner review. */
export default async function WritingExamResultPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  const { attemptId } = await params;
  const result = await getWritingExamResult(attemptId);
  if (!result) notFound();

  const grading = result.status === "grading" || result.status === "scoring";
  const membersOnly =
    result.status === "done" && result.score === null && result.tasks.some((t) => t.submission?.feedbackStatus === "members_only");

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <Link href="/practice/exams" className="flex w-fit items-center gap-1 rounded text-[15px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Mock exams
      </Link>

      <h1 className="mt-2.5 text-[28px] font-bold tracking-[-0.025em] sm:text-[34px]">Mock exam result</h1>
      {result.set && (
        <p className="mt-1 text-[15px] text-muted-foreground">
          {formatMonth(result.set.month)} · Set {result.set.number}
        </p>
      )}

      <div className="mt-6 rounded-[24px] border border-border bg-surface px-7 py-6">
        {result.status === "done" && result.score !== null ? (
          <>
            <div className="flex flex-wrap items-end gap-4">
              <p className="text-[56px] font-extrabold leading-none tracking-[-0.04em] tabular-nums text-foreground">
                {result.score}
                <span className="text-[22px] font-bold tracking-normal text-muted-foreground"> / 20</span>
              </p>
              <Chip variant="accent" className="mb-2 px-3 py-1 text-sm font-semibold">
                {result.nclc ? `NCLC ${result.nclc}` : "Below NCLC 4"}
              </Chip>
            </div>
            {result.scoreReason && <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-foreground">{result.scoreReason}</p>}
            <p className="mt-2 text-sm text-muted-foreground">{SCORE_LABEL}</p>
          </>
        ) : (
          <div>
            {grading ? (
              <ResultPoller attemptId={result.attemptId} handedInAtMs={result.finishedAt?.getTime() ?? null} />
            ) : result.status === "failed" ? (
              <div className="space-y-3">
                <p className="text-xl font-bold">Not graded yet</p>
                <p className="text-[15px] text-muted-foreground">Your answers are saved. Grading didn&apos;t finish.</p>
                <RetryGradingButton attemptId={result.attemptId} />
              </div>
            ) : membersOnly ? (
              <div className="space-y-2">
                <p className="text-xl font-bold">Your answers are saved</p>
                <MembersOnlyNote feature="ai" />
              </div>
            ) : (
              <p className="text-[15px] text-muted-foreground">Not graded</p>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        {result.tasks.map(({ task, submission }) => (
          <section key={task.id} className="flex flex-col rounded-[24px] border border-border bg-surface px-6 py-5">
            <h2 className="text-lg font-bold">
              Tâche {task.tache}
              {submission && <span className="font-medium tabular-nums text-muted-foreground"> · {submission.wordCount} words</span>}
            </h2>
            {!submission ? (
              <p className="mt-3 text-[15px] text-muted-foreground">Not answered</p>
            ) : (
              <>
                {submission.examReview ? (
                  <dl className="mt-3 space-y-3">
                    {EXAM_CRITERIA.map((criterion) => (
                      <div key={criterion}>
                        <dt className="text-sm font-semibold text-foreground">{EXAM_CRITERION_LABELS[criterion]}</dt>
                        <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{submission.examReview![criterion].comment}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-3 text-[15px] text-muted-foreground">
                    {submission.feedbackStatus === "pending" ? "Grading…" : submission.feedbackStatus === "failed" ? "Not graded yet" : "No review"}
                  </p>
                )}
                <Link
                  href={`/practice/${submission.id}/feedback?attemptId=${encodeURIComponent(result.attemptId)}`}
                  className="mt-auto inline-flex items-center gap-1.5 self-start rounded pt-4 text-sm font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  View feedback
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
