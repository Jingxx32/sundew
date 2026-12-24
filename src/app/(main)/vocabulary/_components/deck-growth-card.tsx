import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import type { DeckProgress } from "@/lib/actions/vocab-decks";
import type { DeckOverview } from "@/lib/vocabulary/deck-service";
import { startedCount } from "@/lib/vocabulary/deck-progress";
import { Button } from "@/components/ui/button";
import { BigNumber } from "../../_components/home-card";
import { LearnedChart } from "./learned-chart";
import { StageBar, StageLegend } from "./stage-bar";

function formatShare(share: number): string {
  return share < 0.01 ? "less than 1%" : `${Math.round(share * 100)}%`;
}

/** How far the learner has come with deck words: the total, how well they hold, and what is left today. */
export function DeckGrowthCard({ overview, progress }: { overview: DeckOverview; progress: DeckProgress }) {
  const { learned, learnedLastWeek, days, stages, coverage, today } = progress;

  if (startedCount(stages) === 0) {
    return (
      <div className="flex items-center gap-3.5 rounded-[20px] border border-border bg-surface px-6 py-5 shadow-card">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Layers className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-base font-bold tracking-[-0.01em]">TCF Canada Leveled Vocabulary</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Words from TCF listening &amp; reading questions. Start with A1 and skip words you already know.
          </p>
        </div>
      </div>
    );
  }

  const dueLevel = overview.levels.find((l) => l.level === overview.firstDueLevel);
  const learnedOnSeveralDays = days.length > 0 && days[0].total < learned;

  return (
    <section className="rounded-[20px] border border-border bg-surface shadow-card" aria-labelledby="words-learned">
      <div className="space-y-5 p-6">
        <div className="grid items-end gap-6 sm:grid-cols-[220px_1fr]">
          <div>
            <h2 id="words-learned" className="mb-3 text-sm font-semibold text-muted-foreground">Words learned</h2>
            <BigNumber>{learned.toLocaleString()}</BigNumber>
            <p className="mt-3 text-sm text-muted-foreground tabular-nums">+{learnedLastWeek.toLocaleString()} in the last 7 days</p>
          </div>
          {learnedOnSeveralDays && <LearnedChart days={days} />}
        </div>

        <div>
          <StageBar stages={stages} />
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground tabular-nums">
            <StageLegend stages={stages} />
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          Your words make up <span className="font-semibold text-foreground">{formatShare(coverage)}</span> of the vocabulary in TCF questions.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
        <p className="text-sm tabular-nums">
          <span className="font-semibold">Today</span>
          <span className="text-muted-foreground">
            {today.limits.newPerDay > 0 && ` · ${today.newDone} of ${today.limits.newPerDay} new words`}
            {overview.totalDue > 0 ? ` · ${overview.totalDue.toLocaleString()} due` : " · nothing due"}
          </span>
        </p>
        {dueLevel && (
          <Button asChild>
            <Link href={`/vocabulary/decks/${dueLevel.level.toLowerCase()}/study?mode=review`}>
              Review {dueLevel.due.toLocaleString()} in {dueLevel.level}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
