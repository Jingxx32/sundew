import Link from "next/link";
import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";
import type { DeckLevelSummary } from "@/lib/vocabulary/deck-service";
import { startedCount, type StageCounts } from "@/lib/vocabulary/deck-progress";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { StageBar, StageLegend } from "./stage-bar";

const LEVEL_DESCRIPTIONS: Record<CefrLevel, string> = {
  A1: "Core everyday words from foundational TCF dialogues & notices",
  A2: "Routine life, travel, services, and short workplace messages",
  B1: "Opinions, news summaries, and everyday discussions",
  B2: "Abstract arguments, formal correspondence, and nuanced media",
  C1: "Academic, editorial, and subtle idiomatic vocabulary",
  C2: "Rare precision terms appearing in top-band TCF items",
};

function LevelCard({ item, stages }: { item: DeckLevelSummary; stages: StageCounts }) {
  const started = startedCount(stages);
  const startedPct = item.total > 0 ? Math.round((started / item.total) * 100) : 0;
  const slug = item.level.toLowerCase();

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
              {started.toLocaleString()} / {item.total.toLocaleString()} started
            </span>
            <span className="text-muted-foreground tabular-nums">{startedPct}%</span>
          </div>
          <StageBar stages={stages} total={item.total} className="h-2" />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{item.newCount.toLocaleString()} new</span>
            <StageLegend stages={stages} hideEmpty />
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
          <Button asChild size="sm" variant={item.due === 0 && (item.level === "A1" || started > 0) ? "default" : "outline"} className="flex-1">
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

export function DeckOverviewGrid({
  levels,
  stagesByLevel,
}: {
  levels: DeckLevelSummary[];
  stagesByLevel: Record<CefrLevel, StageCounts>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {levels.map((item) => (
        <LevelCard key={item.level} item={item} stages={stagesByLevel[item.level]} />
      ))}
    </div>
  );
}
