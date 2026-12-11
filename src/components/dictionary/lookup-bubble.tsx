"use client";

import type { CSSProperties } from "react";
import { X } from "lucide-react";
import type { DictionaryLookup } from "@/lib/actions/dictionary";
import { cn } from "@/lib/utils";
import { EntryCard } from "./entry-card";
import type { DictSourceAttr, MarkEvent } from "./selection";

export const BUBBLE_SIZE = { w: 360, h: 420 };

/**
 * The entry card: floats beside the selection on desktop, and opens as a bottom sheet on phones
 * so it never clips off narrow screens or hides under the thumb.
 */
export function LookupBubble({
  position,
  word,
  sentence,
  attr,
  lookup,
  error,
  onClose,
  onLookup,
  onConjugate,
  onMarked,
  onCreated,
}: {
  position: { x: number; y: number };
  word: string;
  sentence: string | null;
  attr: DictSourceAttr;
  lookup: DictionaryLookup | null;
  error: string | null;
  onClose: () => void;
  onLookup: (word: string) => void;
  onConjugate: (infinitive: string, surface: string) => void;
  onMarked: (lemma: string, kind: MarkEvent) => void;
  onCreated: (lookup: DictionaryLookup) => void;
}) {
  const vars = {
    "--x": `${position.x}px`,
    "--y": `${position.y}px`,
    "--bw": `${BUBBLE_SIZE.w}px`,
    "--bh": `${BUBBLE_SIZE.h}px`,
  } as CSSProperties;

  return (
    <>
      <div
        aria-hidden="true"
        data-companion-ui
        onClick={onClose}
        className="fixed inset-0 z-[59] bg-foreground/25 backdrop-blur-[1px] sm:hidden"
      />
      <div
        role="dialog"
        aria-label={`Dictionary: ${word}`}
        data-companion-ui
        style={vars}
        className={cn(
          "fixed z-[60] flex flex-col overflow-hidden border border-border bg-surface shadow-xl",
          // Mobile bottom sheet
          "inset-x-0 bottom-0 max-h-[82dvh] rounded-t-[24px] pb-[env(safe-area-inset-bottom)]",
          // Desktop floating bubble
          "sm:inset-auto sm:left-[var(--x)] sm:top-[var(--y)] sm:max-h-[var(--bh)] sm:w-[var(--bw)] sm:rounded-2xl sm:pb-0",
        )}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 sm:py-2">
          <span className="truncate text-sm font-medium text-muted-foreground sm:text-xs">Selected: {word}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dictionary"
            className="flex h-9 w-9 items-center justify-center rounded-full text-subtle-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:h-7 sm:w-7 sm:rounded-md"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-4">
          {error && <p className="text-sm text-danger">{error}</p>}
          {!error && !lookup && (
            <div className="animate-pulse space-y-2.5">
              {[40, 64, 48, 80].map((w, i) => (
                <div key={i} className="h-3.5 rounded bg-surface-muted" style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
          {lookup && (
            <EntryCard
              lookup={lookup}
              word={word}
              sentence={sentence}
              attr={attr}
              onLookup={onLookup}
              onConjugate={onConjugate}
              onMarked={onMarked}
              onCreated={onCreated}
            />
          )}
        </div>
      </div>
    </>
  );
}
