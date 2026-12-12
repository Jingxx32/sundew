"use client";

import type { CSSProperties } from "react";
import { BookmarkPlus, Search, Volume2, X } from "lucide-react";
import type { MarkKind } from "@/lib/actions/dictionary";
import { cn } from "@/lib/utils";
import { MARK_LABELS } from "./selection";

const DESKTOP_ITEM =
  "inline-flex h-9 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50";

/**
 * The action bar for a picked French word: Look up · Mark · Pronounce.
 * On desktop it floats beside the selection; on phones it anchors as a thumb-friendly bottom dock
 * so it never clips off-screen or collides with OS selection handles.
 */
export function SelectionToolbar({
  word,
  position,
  choices,
  pending,
  onLookUp,
  onMark,
  onPronounce,
  onClose,
}: {
  word: string;
  position: { x: number; y: number };
  choices: MarkKind[];
  pending: boolean;
  onLookUp: () => void;
  onMark: (kind: MarkKind) => void;
  onPronounce: () => void;
  onClose: () => void;
}) {
  const vars = { "--x": `${position.x}px`, "--y": `${position.y}px` } as CSSProperties;

  return (
    <div
      role="toolbar"
      aria-label={`Selected word: ${word}`}
      data-companion-ui
      style={vars}
      className={cn(
        "fixed z-[60] border border-border bg-surface shadow-[var(--shadow-float)] animate-[dict-toolbar-in_180ms_cubic-bezier(0.2,0.9,0.3,1)]",
        // Mobile: thumb-friendly floating card anchored above safe area
        "inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] rounded-2xl p-3",
        // Desktop: compact floating pill beside the word
        "sm:inset-auto sm:left-[var(--x)] sm:top-[var(--y)] sm:flex sm:items-center sm:divide-x sm:divide-border sm:overflow-hidden sm:rounded-[var(--radius-button)] sm:p-0",
      )}
      onMouseDown={(e) => e.preventDefault()}
    >
      {/* Mobile header: shows the tapped word + pronounce + dismiss */}
      <div className="mb-2.5 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-base font-bold text-foreground">{word}</span>
          <button
            type="button"
            onClick={onPronounce}
            aria-label={`Pronounce ${word}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-foreground transition-colors active:bg-accent-soft active:text-accent"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss selection"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors active:bg-surface-muted"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Mobile action pills */}
      <div className="flex flex-wrap items-center gap-2 sm:hidden">
        <button
          type="button"
          onClick={onLookUp}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors active:bg-primary-hover"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          Look up
        </button>
        {choices.map((kind, i) => (
          <button
            key={kind}
            type="button"
            disabled={pending}
            onClick={() => onMark(kind)}
            className={cn(
              "inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors disabled:opacity-50",
              i === 0
                ? "bg-accent-soft text-accent active:bg-accent-soft-strong"
                : "border border-border bg-surface text-foreground active:bg-surface-muted",
            )}
          >
            {i === 0 && <BookmarkPlus className="h-4 w-4" aria-hidden="true" />}
            {MARK_LABELS[kind]}
          </button>
        ))}
      </div>

      {/* Desktop compact pill items */}
      <button type="button" className={cn(DESKTOP_ITEM, "hidden pl-3.5 text-accent hover:bg-accent-soft sm:inline-flex")} onClick={onLookUp}>
        <Search className="h-3.5 w-3.5" aria-hidden="true" />
        Look up
      </button>
      {choices.map((kind, i) => (
        <button
          key={kind}
          type="button"
          className={cn(DESKTOP_ITEM, "hidden sm:inline-flex", i > 0 && "font-medium text-muted-foreground")}
          disabled={pending}
          onClick={() => onMark(kind)}
        >
          {i === 0 && <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          {MARK_LABELS[kind]}
        </button>
      ))}
      <button type="button" className={cn(DESKTOP_ITEM, "hidden sm:inline-flex")} onClick={onPronounce} aria-label="Pronounce">
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
