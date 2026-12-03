import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { getDueGapCount } from "@/lib/actions/vocab-gaps";
import { getNotebookSkillCounts } from "@/lib/actions/tcf-notebook";
import { getTcfReviewCount } from "@/lib/actions/tcf";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SKILL_LABELS } from "@/lib/tcf/display";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Review" };

export const dynamic = "force-dynamic";

type ReviewTab = "listening" | "reading" | "vocabulary";

const TABS: ReviewTab[] = ["listening", "reading", "vocabulary"];
const TAB_LABELS: Record<ReviewTab, string> = { ...SKILL_LABELS, vocabulary: "Vocabulary" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One queue: what is due, and a Start link only when there is something to start. */
function QueueRow({ title, detail, href, count }: { title: string; detail?: string; href: string; count: number }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {detail && <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>}
      </div>
      {count > 0 && (
        <Button asChild>
          <Link href={href}>
            Start
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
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

  const { skill: requested } = await searchParams;
  const active = TABS.find((tab) => tab === requested) ?? TABS.find((tab) => counts[tab] > 0) ?? "listening";

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className="text-[38px] font-bold tracking-[-0.025em]">Review</h1>
        <nav aria-label="Review by skill" className="flex w-full rounded-lg border border-border/70 bg-surface p-1 sm:w-auto">
          {TABS.map((tab) => (
            <Link
              key={tab}
              href={`/review?skill=${tab}`}
              aria-current={tab === active ? "page" : undefined}
              className={cn(
                "flex-1 whitespace-nowrap rounded-md px-2 py-1.5 text-center text-[13px] font-medium transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:flex-none sm:px-4 sm:text-sm",
                tab === active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {TAB_LABELS[tab]} · {counts[tab]}
            </Link>
          ))}
        </nav>
      </header>

      <h2 className="mb-3 text-lg font-semibold">{TAB_LABELS[active]}</h2>
      {active === "vocabulary" ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <h3 className="text-[15px] font-semibold text-foreground">{plural(vocabularyDue, "word")} due</h3>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/vocabulary">Browse vocabulary</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/notebook">Browse notebook</Link>
            </Button>
            {vocabularyDue > 0 && (
              <Button asChild>
                <Link href="/vocabulary/review">
                  Start
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
        </Card>
      ) : hasTcf ? (
        <Card className="divide-y divide-border">
          <QueueRow
            title="Notebook cards"
            detail={`${queues[active].notes} due`}
            href={`/review/session?skill=${active}`}
            count={queues[active].notes}
          />
          <QueueRow
            title="Questions to retry"
            detail={`${queues[active].retry} (missed or marked unsure)`}
            href={`/tcf/review?skill=${active}`}
            count={queues[active].retry}
          />
        </Card>
      ) : (
        <Card className="px-5 py-4">
          <p className="text-sm text-muted-foreground">TCF review is available to members.</p>
        </Card>
      )}
    </div>
  );
}
