import Link from "next/link";
import { getDueGapCards, getDueGapCount, getNewGapCount, listGaps, type GapQueue } from "@/lib/actions/vocab-gaps";
import { cn } from "@/lib/utils";
import { GapReviewRunner } from "./_components/gap-review-runner";
import { GapList } from "./_components/gap-list";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vocabulary review" };

export const dynamic = "force-dynamic";

/** Looked-up words in two queues: due again (default), or `?mode=new` for words never studied. */
export default async function VocabReviewPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  const queue: GapQueue = mode === "new" ? "new" : "review";
  const [cards, rows, dueCount, newCount] = await Promise.all([
    getDueGapCards(queue),
    listGaps(),
    getDueGapCount(),
    getNewGapCount(),
  ]);
  const tabs = [
    { queue: "review", href: "/vocabulary/review", label: "Review", count: dueCount },
    { queue: "new", href: "/vocabulary/review?mode=new", label: "New words", count: newCount },
  ] as const;

  return (
    <div className="mx-auto max-w-2xl px-5 py-6 sm:px-8 sm:py-10">
      <h1 className="mb-1 text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">
        {queue === "new" ? "New words" : "Vocabulary review"}
      </h1>
      <p className="mb-5 text-sm text-muted-foreground sm:text-base">
        {queue === "new" ? "Words you looked up and have not studied yet." : "Words you have studied that are due again."}
      </p>
      <nav aria-label="Word queue" className="mb-6 flex w-fit rounded-full border border-border bg-surface p-1 shadow-card">
        {tabs.map((tab) => (
          <Link
            key={tab.queue}
            href={tab.href}
            aria-current={tab.queue === queue ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
              tab.queue === queue ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label} · <span className="tabular-nums">{tab.count}</span>
          </Link>
        ))}
      </nav>
      <GapReviewRunner key={queue} initialCards={cards} queue={queue} />

      <details className="mt-8 rounded-[20px] border border-border bg-surface px-5 py-4 shadow-card">
        <summary className="cursor-pointer text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
          All words ({rows.length})
        </summary>
        <div className="mt-4">
          <GapList rows={rows} />
        </div>
      </details>
    </div>
  );
}
