import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { TodayReview } from "@/lib/actions/today";
import { Button } from "@/components/ui/button";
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
  const first = queues.find((q) => q.due > 0);
  const status =
    due > 0 ? `${due} left to clear everything due today.` : done > 0 ? "All clear for today." : "Nothing is due today.";

  return (
    <HomeCard title={<>Review <span className="font-medium text-subtle-foreground">·</span> Today&apos;s goal</>} href="/review" actionLabel="Open Review">
      <div className="grid flex-1 border-t border-border sm:grid-cols-[250px_1fr]">
        <div className="flex items-end bg-gradient-to-br from-level-a1 to-level-b1 p-6">
          <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
            <p className="text-sm font-semibold text-muted-foreground">Done today</p>
            <p className="mt-1.5 text-[44px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
              {done}
              {target > 0 && <span className="text-[28px] font-bold text-subtle-foreground"> / {target}</span>}
            </p>
            {target > 0 && (
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-label={`${done} of ${target} done`}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((done / target) * 100)}%` }} />
              </div>
            )}
            <p className="mt-2.5 text-sm leading-normal text-muted-foreground">{status}</p>
            {first && (
              <Button asChild size="lg" className="mt-3.5">
                <Link href={`/review?skill=${first.key}`}>
                  Start review
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
        </div>

        <div className={`grid grid-cols-1 gap-px border-t border-border bg-border sm:border-l sm:border-t-0 ${queues.length === 3 ? "md:grid-cols-3" : ""}`}>
          {queues.map((q) => (
            <Link
              key={q.key}
              href={`/review?skill=${q.key}`}
              className="block bg-surface px-6 py-[22px] transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
            >
              <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">{q.due}</p>
              <p className="mt-1 text-sm text-muted-foreground">{q.label} due</p>
              {q.lines.length > 0 && (
                <p className="mt-3.5 text-[15px] text-muted-foreground">
                  {q.lines.map((line) => <span key={line} className="block">{line}</span>)}
                </p>
              )}
              {q.done > 0 && <p className="mt-2 text-[13px] tabular-nums text-success">{q.done} done today</p>}
            </Link>
          ))}
        </div>
      </div>
    </HomeCard>
  );
}
