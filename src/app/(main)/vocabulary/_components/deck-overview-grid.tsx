import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, RotateCcw } from "lucide-react";
import type { DeckLevelSummary, DeckOverview } from "@/lib/vocabulary/deck-service";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const LEVEL_DESCRIPTIONS: Record<CefrLevel, string> = {
  A1: "Core everyday words from foundational TCF dialogues & notices",
  A2: "Routine life, travel, services, and short workplace messages",
  B1: "Opinions, news summaries, and everyday discussions",
  B2: "Abstract arguments, formal correspondence, and nuanced media",
  C1: "Academic, editorial, and subtle idiomatic vocabulary",
  C2: "Rare precision terms appearing in top-band TCF items",
};

function LevelCard({ item }: { item: DeckLevelSummary }) {
  const completed = item.known + item.mastered;
  const completedPct = item.total > 0 ? Math.round((completed / item.total) * 100) : 0;
  const learningPct = item.total > 0 ? Math.round((item.learning / item.total) * 100) : 0;
  const slug = item.level.toLowerCase();
  const hasStarted = completed > 0 || item.learning > 0;

  return (
    <div className="flex flex-col justify-between rounded-[20px] border border-border bg-surface p-5 shadow-card transition-colors hover:border-foreground/20 sm:p-6">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset",
                CEFR_CHIP_CLASSES[item.level],
              )}
            >
              {item.level}
            </span>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {item.total.toLocaleString()} words · {item.packCount} packs
            </span>
          </div>
          {item.due > 0 && (
            <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent tabular-nums">
              {item.due} due
            </span>
          )}
        </div>

        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {LEVEL_DESCRIPTIONS[item.level]}
        </p>

        {/* Progress bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground tabular-nums">
              {completed.toLocaleString()} / {item.total.toLocaleString()} known
            </span>
            <span className="text-muted-foreground tabular-nums">{completedPct}%</span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-muted">
            {completedPct > 0 && (
              <div
                className="h-full bg-success transition-[width]"
                style={{ width: `${completedPct}%` }}
              />
            )}
            {learningPct > 0 && (
              <div
                className="h-full bg-accent/70 transition-[width]"
                style={{ width: `${Math.min(learningPct, 100 - completedPct)}%` }}
              />
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{item.newCount.toLocaleString()} new</span>
            <span>·</span>
            <span>{item.learning.toLocaleString()} learning</span>
            {item.mastered > 0 && (
              <>
                <span>·</span>
                <span>{item.mastered.toLocaleString()} mastered</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 pt-4 border-t border-border">
        {item.due > 0 && (
          <Button asChild size="sm" className="flex-1">
            <Link href={`/vocabulary/decks/${slug}/study?mode=review`}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Review ({item.due})
            </Link>
          </Button>
        )}
        {item.newCount > 0 && (
          <Button asChild size="sm" variant={item.due === 0 && (item.level === "A1" || hasStarted) ? "default" : "outline"} className="flex-1">
            <Link href={`/vocabulary/decks/${slug}/study?mode=learn`}>
              New words ({item.newCount.toLocaleString()})
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
        {item.due === 0 && item.newCount === 0 && (
          <span className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold text-success">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            All done
          </span>
        )}
        <Button asChild size="sm" variant="outline">
          <Link href={`/vocabulary/decks/${slug}`}>Browse</Link>
        </Button>
      </div>
    </div>
  );
}

export function DeckOverviewGrid({ overview }: { overview: DeckOverview }) {
  const pct = overview.totalWords > 0 ? Math.round((overview.totalCompleted / overview.totalWords) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-border bg-surface px-6 py-5 shadow-card">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-base font-bold tracking-[-0.01em] text-foreground">
              TCF Canada Leveled Vocabulary · {overview.totalCompleted.toLocaleString()} / {overview.totalWords.toLocaleString()} known ({pct}%)
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Extracted from TCF listening &amp; reading questions, ordered by exam frequency. Start with A1 and skip words you already know.
            </p>
          </div>
        </div>
        {overview.totalDue > 0 && overview.firstDueLevel && (
          <Button asChild size="lg">
            <Link href={`/vocabulary/decks/${overview.firstDueLevel.toLowerCase()}/study?mode=review`}>
              Review {overview.totalDue} due
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {overview.levels.map((item) => (
          <LevelCard key={item.level} item={item} />
        ))}
      </div>
    </div>
  );
}
