"use client";

import { X } from "lucide-react";
import type { DictionaryLookup } from "@/lib/actions/dictionary";
import { EntryCard } from "./entry-card";
import type { DictSourceAttr, MarkEvent } from "./selection";

export const BUBBLE_SIZE = { w: 360, h: 420 };

/** The entry card floating next to the selection it came from. */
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
  return (
    <div
      role="dialog"
      aria-label={`Dictionary: ${word}`}
      data-companion-ui
      style={{ left: position.x, top: position.y, width: BUBBLE_SIZE.w, maxHeight: BUBBLE_SIZE.h }}
      className="fixed z-[60] flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2">
        <span className="truncate text-xs font-medium text-muted-foreground">Selected: {word}</span>
        <button type="button" onClick={onClose} aria-label="Close dictionary" className="rounded-md text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="overflow-y-auto p-4">
        {error && <p className="text-sm text-danger">{error}</p>}
        {!error && !lookup && (
          <div className="space-y-2 animate-pulse">
            {[40, 64, 48, 80].map((w, i) => (
              <div key={i} className="h-3 rounded bg-surface-muted" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        {lookup && (
          <EntryCard lookup={lookup} word={word} sentence={sentence} attr={attr} onLookup={onLookup} onConjugate={onConjugate} onMarked={onMarked} onCreated={onCreated} />
        )}
      </div>
    </div>
  );
}
