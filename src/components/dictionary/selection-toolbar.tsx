"use client";

import { BookmarkPlus, Search, Volume2 } from "lucide-react";
import type { MarkKind } from "@/lib/actions/dictionary";
import { cn } from "@/lib/utils";
import { MARK_LABELS } from "./selection";

const ITEM =
  "inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50";

/** The small bar over selected French text: Look up · Mark · Pronounce. */
export function SelectionToolbar({
  position,
  choices,
  pending,
  onLookUp,
  onMark,
  onPronounce,
}: {
  position: { x: number; y: number };
  choices: MarkKind[];
  pending: boolean;
  onLookUp: () => void;
  onMark: (kind: MarkKind) => void;
  onPronounce: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Selected word"
      data-companion-ui
      style={{ left: position.x, top: position.y }}
      className="fixed z-[60] flex items-center divide-x divide-border overflow-hidden rounded-[var(--radius-button)] border border-border bg-surface shadow-lg"
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" className={ITEM} onClick={onLookUp}>
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        Look up
      </button>
      {choices.map((kind, i) => (
        <button key={kind} type="button" className={cn(ITEM, i > 0 && "font-medium text-muted-foreground")} disabled={pending} onClick={() => onMark(kind)}>
          {i === 0 && <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          {MARK_LABELS[kind]}
        </button>
      ))}
      <button type="button" className={ITEM} onClick={onPronounce} aria-label="Pronounce">
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
