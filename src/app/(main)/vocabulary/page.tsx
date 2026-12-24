import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getVocabEntries } from "@/lib/actions/vocabulary";
import { getCefrLevel } from "@/lib/actions/settings";
import { getDueGapCount, getNewGapCount } from "@/lib/actions/vocab-gaps";
import { getDeckOverview, getDeckProgress } from "@/lib/actions/vocab-decks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { VocabBrowser } from "./_components/vocab-browser";
import { DeckGrowthCard } from "./_components/deck-growth-card";
import { DeckOverviewGrid } from "./_components/deck-overview-grid";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vocabulary" };

export const dynamic = "force-dynamic";

type VocabTab = "decks" | "lookups";

export default async function VocabularyPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const activeTab: VocabTab = tab === "lookups" ? "lookups" : "decks";

  const [overview, progress, entries, level, lookupDueCount, lookupNewCount] = await Promise.all([
    getDeckOverview(),
    activeTab === "decks" ? getDeckProgress() : Promise.resolve(null),
    activeTab === "lookups" ? getVocabEntries() : Promise.resolve([]),
    activeTab === "lookups" ? getCefrLevel() : Promise.resolve(null),
    getDueGapCount(),
    activeTab === "lookups" ? getNewGapCount() : Promise.resolve(0),
  ]);

  const totalDue = overview.totalDue + lookupDueCount;

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Vocabulary</h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            {activeTab === "decks"
              ? "TCF Canada A1–C2 vocabulary decks from listening and reading"
              : "Every word you looked up while reading or practising TCF"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <nav
            aria-label="Vocabulary view"
            className="flex rounded-full border border-border bg-surface p-1 shadow-card"
          >
            <Link
              href="/vocabulary?tab=decks"
              aria-current={activeTab === "decks" ? "page" : undefined}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                activeTab === "decks"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Leveled decks
            </Link>
            <Link
              href="/vocabulary?tab=lookups"
              aria-current={activeTab === "lookups" ? "page" : undefined}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                activeTab === "lookups"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              My lookups
            </Link>
          </nav>

          <Button asChild variant="outline">
            <Link href="/notebook">Notebook</Link>
          </Button>
          {activeTab === "lookups" ? (
            <>
              <Button asChild variant="outline">
                <Link href="/vocabulary/review?mode=new">New words ({lookupNewCount})</Link>
              </Button>
              <Button asChild variant={lookupDueCount > 0 ? "default" : "outline"}>
                <Link href="/vocabulary/review">
                  Review ({lookupDueCount})
                  {lookupDueCount > 0 && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </Link>
              </Button>
            </>
          ) : (
            <Button asChild variant={totalDue > 0 ? "default" : "outline"}>
              <Link href="/review?skill=vocabulary">
                Review ({totalDue})
                {totalDue > 0 && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </Link>
            </Button>
          )}
        </div>
      </header>

      {progress ? (
        <div className="space-y-6">
          <DeckGrowthCard overview={overview} progress={progress} />
          <DeckOverviewGrid levels={overview.levels} stagesByLevel={progress.stagesByLevel} />
        </div>
      ) : (
        <VocabBrowser initialEntries={entries} learnerLevel={level ?? "A2"} />
      )}
    </div>
  );
}
