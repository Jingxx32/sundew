import { startedCount, WORD_STAGES, type StageCounts, type WordStage } from "@/lib/vocabulary/deck-progress";
import { cn } from "@/lib/utils";

const STAGE_STYLES: Record<WordStage, { label: string; className: string }> = {
  justLearned: { label: "Just learned", className: "bg-heat-1" },
  settling: { label: "Settling", className: "bg-heat-2" },
  mastered: { label: "Mastered", className: "bg-heat-4" },
  alreadyKnew: { label: "Already knew", className: "bg-subtle-foreground/60" },
};

/** Started words by memory stage. With `total`, the rest of the bar stays empty for words not started. */
export function StageBar({ stages, total, className }: { stages: StageCounts; total?: number; className?: string }) {
  const notStarted = Math.max(0, (total ?? 0) - startedCount(stages));
  return (
    <div className={cn("flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-surface-muted", className)} aria-hidden="true">
      {WORD_STAGES.filter((stage) => stages[stage] > 0).map((stage) => (
        <div key={stage} className={cn("min-w-1 basis-0", STAGE_STYLES[stage].className)} style={{ flexGrow: stages[stage] }} />
      ))}
      {notStarted > 0 && <div className="basis-0" style={{ flexGrow: notStarted }} />}
    </div>
  );
}

export function StageLegend({ stages, hideEmpty = false }: { stages: StageCounts; hideEmpty?: boolean }) {
  return WORD_STAGES.filter((stage) => !hideEmpty || stages[stage] > 0).map((stage) => (
    <span key={stage} className="inline-flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-[3px]", STAGE_STYLES[stage].className)} aria-hidden="true" />
      {STAGE_STYLES[stage].label} {stages[stage].toLocaleString()}
    </span>
  ));
}
