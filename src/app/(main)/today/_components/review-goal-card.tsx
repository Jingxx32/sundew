import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { TodayReview } from "@/lib/actions/today";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HomeCard } from "../../_components/home-card";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Queue = { key: "listening" | "reading" | "vocabulary"; label: string; due: number; done: number; lines: string[] };

/** Today's review goal: clear what is due. Target = done today + still due, across the queues. */
export function ReviewGoalCard({ review }: { review: TodayReview }) {
  const queues: Queue[] = [
    ...(review.hasTcf
      ? (["listening", "reading"] as const).map((key) => {
          const q = review[key];
          const lines = [q.retry > 0 && `${q.retry} to retry`, q.notes > 0 && plural(q.notes, "notebook card")].filter(Boolean) as string[];
          return { key, label: key === "listening" ? "Listening" : "Reading", due: q.due, done: q.done, lines };
        })
      : []),
    {
      key: "vocabulary",
      label: "Vocabulary",
      due: review.vocabulary.due,
      done: review.vocabulary.done,
      lines: review.vocabulary.due > 0 ? [plural(review.vocabulary.due, "word")] : [],
    },
  ];
  const done = queues.reduce((n, q) => n + q.done, 0);
  const due = queues.reduce((n, q) => n + q.due, 0);
  const target = done + due;
  const allClear = due === 0 && done > 0;
  const first = queues.find((q) => q.due > 0);
  const status =
    due > 0 ? `${due} left to clear everything due today.` : done > 0 ? "All clear for today." : "Nothing is due today.";

  return (
    <HomeCard
      title={<>Review <span className="font-medium text-subtle-foreground">·</span> Today&apos;s goal</>}
      href="/review"
      actionLabel="Open Review"
    >
      <div className="grid flex-1 border-t border-border sm:grid-cols-[240px_1fr]">
        <div className="flex items-end bg-gradient-to-br from-level-a1 via-level-a2/75 to-level-b1 p-5 sm:p-6">
          <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
            <p className="text-[13px] font-semibold text-muted-foreground">Done today</p>
            <p className="mt-1.5 text-[42px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
              {done}
              {target > 0 && <span className="text-[26px] font-bold text-subtle-foreground"> / {target}</span>}
            </p>
            {target > 0 && (
              <div
                role="progressbar"
                aria-valuenow={done}
                aria-valuemin={0}
                aria-valuemax={target}
                aria-label={`${done} of ${target} done`}
                className="mt-3 h-2 overflow-hidden rounded-full bg-surface-muted"
              >
                <div
                  className={cn("h-full rounded-full transition-[width,background-color]", allClear ? "bg-success" : "bg-primary")}
                  style={{ width: `${Math.round((done / target) * 100)}%` }}
                />
              </div>
            )}
            <p className="mt-2.5 text-sm leading-snug text-muted-foreground">{status}</p>
            {first && (
              <Button asChild size="lg" className="mt-4 w-full justify-between px-5">
                <Link href={`/review?skill=${first.key}`}>
                  Start review
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-col divide-y divide-border border-t border-border sm:border-l sm:border-t-0">
          {queues.map((q) => (
            <Link
              key={q.key}
              href={`/review?skill=${q.key}`}
              className="group flex flex-1 items-center justify-between gap-4 bg-surface px-6 py-4 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold tracking-[-0.01em] text-foreground transition-colors group-hover:text-accent">
                    {q.label}
                  </span>
                  {q.done > 0 && (
                    <span className="inline-flex items-center rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold tabular-nums text-success">
                      {q.done} done
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {q.lines.length > 0 ? q.lines.join(" · ") : q.done > 0 ? "Cleared for today" : "Nothing due"}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <div className="text-right">
                  <p
                    className={cn(
                      "text-[28px] font-extrabold leading-none tracking-[-0.03em] tabular-nums",
                      q.due > 0 ? "text-foreground" : "text-subtle-foreground",
                    )}
                  >
                    {q.due}
                  </p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">due</p>
                </div>
                <ChevronRight
                  className="h-4 w-4 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                  aria-hidden="true"
                />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </HomeCard>
  );
}
