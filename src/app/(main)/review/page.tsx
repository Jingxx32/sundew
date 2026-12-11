import Link from "next/link";
import { ArrowRight, BookA, Check, NotebookPen, RotateCcw, type LucideIcon } from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { getDueGapCount } from "@/lib/actions/vocab-gaps";
import { getNotebookSkillCounts } from "@/lib/actions/tcf-notebook";
import { getTcfReviewCount } from "@/lib/actions/tcf";
import { Button } from "@/components/ui/button";
import { SKILL_LABELS } from "@/lib/tcf/display";
import { cn } from "@/lib/utils";
import { HomeCard } from "../_components/home-card";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Review" };

export const dynamic = "force-dynamic";

type ReviewTab = "listening" | "reading" | "vocabulary";

const TABS: ReviewTab[] = ["listening", "reading", "vocabulary"];
const TAB_LABELS: Record<ReviewTab, string> = { ...SKILL_LABELS, vocabulary: "Vocabulary" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One queue: what is due, and a Start link only when there is something to start. */
function QueueRow({
  icon: Icon,
  title,
  detail,
  href,
  count,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  href: string;
  count: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-7">
      <div className="flex min-w-0 items-center gap-3.5">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
            count > 0 ? "bg-accent-soft text-accent" : "bg-surface-muted text-muted-foreground",
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-bold tracking-[-0.01em] text-foreground">{title}</h3>
          {detail && <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>}
        </div>
      </div>

      {count > 0 ? (
        <Button asChild size="lg">
          <Link href={href}>
            Start
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
          <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
          Clear
        </span>
      )}
    </div>
  );
}

/**
 * One review page over the existing queues: per TCF skill the notebook cards and the
 * questions to retry, and the vocabulary gap cards. Open to guests; the TCF queues need
 * TCF access (a guest on the free tests has it unless the sample switch is off).
 */
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ skill?: string }> }) {
  const user = await requirePageUser();
  const hasTcf = tcfAccessFor(user.access, guestTcfSampleEnabled()) !== "none";
  const noNotes = { due: 0, cards: 0 };
  const [vocabularyDue, listeningNotes, readingNotes, listeningRetry, readingRetry] = await Promise.all([
    getDueGapCount(),
    hasTcf ? getNotebookSkillCounts("listening") : noNotes,
    hasTcf ? getNotebookSkillCounts("reading") : noNotes,
    // Summary reads: 0 without TCF access, never a locked-feature error.
    getTcfReviewCount("listening"),
    getTcfReviewCount("reading"),
  ]);
  const queues = {
    listening: { notes: listeningNotes.due, retry: listeningRetry },
    reading: { notes: readingNotes.due, retry: readingRetry },
  };
  const counts: Record<ReviewTab, number> = {
    listening: queues.listening.notes + queues.listening.retry,
    reading: queues.reading.notes + queues.reading.retry,
    vocabulary: vocabularyDue,
  };
  const totalDue = counts.listening + counts.reading + counts.vocabulary;

  const { skill: requested } = await searchParams;
  const active = TABS.find((tab) => tab === requested) ?? TABS.find((tab) => counts[tab] > 0) ?? "listening";

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Review</h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            {totalDue > 0 ? `${plural(totalDue, "item")} due across your queues` : "Everything due is clear for today"}
          </p>
        </div>

        <nav
          aria-label="Review by skill"
          className="flex w-full rounded-full border border-border bg-surface p-1.5 shadow-card sm:w-auto"
        >
          {TABS.map((tab) => (
            <Link
              key={tab}
              href={`/review?skill=${tab}`}
              aria-current={tab === active ? "page" : undefined}
              className={cn(
                "flex-1 whitespace-nowrap rounded-full px-2 py-2 text-center text-xs font-semibold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:flex-none sm:px-5 sm:text-sm",
                tab === active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {TAB_LABELS[tab]} · <span className="tabular-nums">{counts[tab]}</span>
            </Link>
          ))}
        </nav>
      </header>

      <div className="mt-9">
        <HomeCard
          title={TAB_LABELS[active]}
          href={active === "vocabulary" ? "/vocabulary" : `/${active}`}
          actionLabel={`Open ${TAB_LABELS[active]}`}
          actionVariant="subtle"
        >
          {active === "vocabulary" ? (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border px-6 py-6 sm:px-7">
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    vocabularyDue > 0 ? "bg-accent-soft text-accent" : "bg-surface-muted text-muted-foreground",
                  )}
                >
                  <BookA className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-bold tracking-[-0.01em] text-foreground">
                    {plural(vocabularyDue, "word")} due
                  </h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {vocabularyDue > 0 ? "Spaced-repetition flashcards from your lookups" : "No word cards due right now"}
                  </p>
                </div>
              </div>
              <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
                {vocabularyDue > 0 && (
                  <Button asChild size="lg" className="w-full sm:order-last sm:w-auto">
                    <Link href="/vocabulary/review">
                      Start
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
                <Button asChild variant="outline" className="flex-1 sm:flex-none">
                  <Link href="/vocabulary">Browse vocabulary</Link>
                </Button>
                <Button asChild variant="outline" className="flex-1 sm:flex-none">
                  <Link href="/notebook">Browse notebook</Link>
                </Button>
              </div>
            </div>
          ) : hasTcf ? (
            <div className="divide-y divide-border border-t border-border">
              <QueueRow
                icon={NotebookPen}
                title="Notebook"
                detail={`${queues[active].notes} due`}
                href={`/review/session?skill=${active}`}
                count={queues[active].notes}
              />
              <QueueRow
                icon={RotateCcw}
                title="Questions to retry"
                detail={`${queues[active].retry} (missed or marked unsure)`}
                href={`/tcf/review?skill=${active}`}
                count={queues[active].retry}
              />
            </div>
          ) : (
            <div className="border-t border-border px-6 py-6 sm:px-7">
              <p className="text-[15px] text-muted-foreground">TCF review is available to members.</p>
            </div>
          )}
        </HomeCard>
      </div>
    </div>
  );
}
