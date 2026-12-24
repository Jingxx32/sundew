"use client";

import { useRef, useState } from "react";
import type { CefrLevel } from "@/lib/cefr";
import { startedCount, type StageCounts } from "@/lib/vocabulary/deck-progress";
import { cn } from "@/lib/utils";
import { StageBar, StageLegend } from "../../../_components/stage-bar";

type MapPack = { packNumber: number; total: number; newCount: number };

const ARROW_STEPS: Record<string, number> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };

function describe({ packNumber, total, newCount }: MapPack): string {
  return `Pack ${packNumber} · ${total - newCount} of ${total} started`;
}

/** One square per pack, filled by the share of its words that are started. The line below reads out the pointed-at pack. */
export function WordMap({
  level,
  packs,
  stages,
  total,
  onOpenPack,
}: {
  level: CefrLevel;
  packs: MapPack[];
  stages: StageCounts;
  total: number;
  onOpenPack: (packNumber: number) => void;
}) {
  const [selected, setSelected] = useState(() => Math.max(0, packs.findIndex((p) => p.newCount > 0)));
  const squares = useRef<(HTMLButtonElement | null)[]>([]);

  return (
    <section className="rounded-[20px] border border-border bg-surface p-5 shadow-card sm:p-6" aria-label={`${level} word map`}>
      <p className="mb-2.5 text-sm font-semibold tabular-nums">
        {startedCount(stages).toLocaleString()} / {total.toLocaleString()} started
      </p>
      <StageBar stages={stages} total={total} />
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground tabular-nums">
        <StageLegend stages={stages} />
      </div>

      <h2 className="mb-3 mt-6 text-sm font-semibold">
        All {packs.length} {level} packs
      </h2>
      <div
        role="group"
        aria-label="Packs. Use the arrow keys to move and Enter to open one."
        onKeyDown={(event) => {
          const step = ARROW_STEPS[event.key];
          const next = selected + (step ?? 0);
          if (!step || !packs[next]) return;
          event.preventDefault();
          setSelected(next);
          squares.current[next]?.focus();
        }}
        className="flex flex-wrap gap-1.5"
      >
        {packs.map((pack, i) => (
          <button
            key={pack.packNumber}
            ref={(node) => {
              squares.current[i] = node;
            }}
            type="button"
            tabIndex={i === selected ? 0 : -1}
            aria-label={describe(pack)}
            onPointerEnter={() => setSelected(i)}
            onClick={() => onOpenPack(pack.packNumber)}
            className={cn(
              "flex h-6 w-6 items-end overflow-hidden rounded-[5px] bg-surface-muted ring-1 ring-inset ring-border focus-visible:outline-none",
              i === selected && "outline-2 outline-offset-1 outline-foreground focus-visible:outline-2",
            )}
          >
            {pack.newCount < pack.total && (
              <span
                className="min-h-[3px] w-full bg-heat-2"
                style={{ height: `${((pack.total - pack.newCount) / pack.total) * 100}%` }}
              />
            )}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground tabular-nums" aria-hidden="true">
        {packs[selected] && describe(packs[selected])}
      </p>
    </section>
  );
}
