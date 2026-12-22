import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { PastAnswer } from "@/lib/actions/tasks";
import { frenchSpacing } from "@/lib/text";

const DATE = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

/** "Dec 18, 2026 · 87 words · B1" */
export function answerFacts(answer: Pick<PastAnswer, "submittedAt" | "wordCount" | "estimatedLevel">): string {
  return [DATE.format(answer.submittedAt), `${answer.wordCount} words`, answer.estimatedLevel].filter(Boolean).join(" · ");
}

/** The feedback page also shows an answer saved without feedback. */
export const feedbackLabel = (status: string) =>
  status === "ready" ? "View feedback" : status === "pending" ? "Feedback on its way" : "View answer";

/** Earlier answers to the task on screen, closed by default so a fresh attempt stays a fresh one. */
export function PastAnswers({ answers }: { answers: PastAnswer[] }) {
  if (answers.length === 0) return null;
  return (
    <details className="rounded-[18px] border border-border bg-surface px-5 py-4">
      <summary className="cursor-pointer text-[15px] font-semibold text-foreground">
        Your past answers <span className="tabular-nums text-muted-foreground">({answers.length})</span>
      </summary>
      <ul className="mt-3 divide-y divide-border">
        {answers.map((answer) => (
          <li key={answer.id} className="py-4 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="tabular-nums text-muted-foreground">{answerFacts(answer)}</span>
              <Link
                href={`/practice/${answer.id}/feedback`}
                className="inline-flex items-center gap-1 rounded font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                {feedbackLabel(answer.feedbackStatus)}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <p lang="fr" data-dict-source="none" className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
              {frenchSpacing(answer.contentFr)}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}
