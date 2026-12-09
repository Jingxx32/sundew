"use client";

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
  return (
    <div
      role="status"
      data-companion-ui
      style={{ left: position.x, top: position.y }}
      className="fixed z-[60] flex h-8 items-center gap-2 rounded-[var(--radius-button)] border border-border bg-surface pl-3 pr-1 text-xs shadow-lg"
    >
      <BookmarkCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
      {error ? (
        <span className="text-danger">{error}</span>
      ) : (
        <span className="text-foreground">
          <span className="font-semibold">{lemma}</span> {already ? "already in notebook" : "added to notebook"}
        </span>
      )}
      <button
        type="button"
        onClick={onUndo}
        disabled={pending}
        className="inline-flex h-6 items-center rounded-[var(--radius-button)] px-2 font-semibold text-accent transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
      >
        Undo
      </button>
    </div>
  );
}
