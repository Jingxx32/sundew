"use client";

import type { CSSProperties } from "react";
import { BookmarkCheck } from "lucide-react";

/** Where a word saved from the selection toolbar is confirmed, with a way to take the save back. */
export function UndoToast({
  position,
  lemma,
  already,
  pending,
  error,
  onUndo,
}: {
  position: { x: number; y: number };
  lemma: string;
  /** The word was in the notebook before: Undo only puts its review state back. */
  already: boolean;
  pending: boolean;
  error: string | null;
  onUndo: () => void;
}) {
  const vars = { "--x": `${position.x}px`, "--y": `${position.y}px` } as CSSProperties;
  return (
    <div
      role="status"
      data-companion-ui
      style={vars}
      className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] mx-auto flex h-10 w-fit max-w-[calc(100vw-2rem)] items-center gap-2 rounded-[var(--radius-button)] border border-border bg-surface pl-3.5 pr-1.5 text-xs shadow-lg sm:inset-auto sm:left-[var(--x)] sm:top-[var(--y)] sm:mx-0 sm:h-8 sm:pl-3 sm:pr-1"
    >
      <BookmarkCheck className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
      {error ? (
        <span className="truncate text-danger">{error}</span>
      ) : (
        <span className="truncate text-foreground">
          <span className="font-semibold">{lemma}</span> {already ? "already in notebook" : "added to notebook"}
        </span>
      )}
      <button
        type="button"
        onClick={onUndo}
        disabled={pending}
        className="inline-flex h-7 shrink-0 items-center rounded-[var(--radius-button)] px-2.5 font-semibold text-accent transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50 sm:h-6 sm:px-2"
      >
        Undo
      </button>
    </div>
  );
}
