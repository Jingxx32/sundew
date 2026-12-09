"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { LockKeyhole, Search, X } from "lucide-react";
import { lookupDictionary, type DictionaryLookup } from "@/lib/actions/dictionary";
import { TutorPanel } from "@/app/tcf/_components/tutor-panel";
import { EntryCard } from "@/components/dictionary/entry-card";
import type { MarkEvent } from "@/components/dictionary/selection";
import { userErrorMessage } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { useCompanion } from "./companion-provider";
import { panelPlacement } from "./state";

const NO_SOURCE = { source: null, skill: null } as const;

/**
 * The pet's panel: a typed dictionary, and Ask (the TCF tutor) on question and review
 * pages. It stays mounted while a page has an Ask target and is only hidden when closed,
 * so a streaming tutor answer keeps going (as the old tutor dock did).
 */
export function CompanionPanel({ petPosition, open }: { petPosition: { x: number; y: number }; open: boolean }) {
  const { state, dispatch, notifyMarked, openConjugation } = useCompanion();
  const panelRef = useRef<HTMLDivElement>(null);
  // Renders only after the pet has a position, so `window` is always there.
  const place = panelPlacement(petPosition, { w: window.innerWidth, h: window.innerHeight });
  // Where the learner dragged the panel by its header. Moving the pet puts it back beside the pet.
  const [moved, setMoved] = useState<{ left: number; top: number } | null>(null);
  const [anchor, setAnchor] = useState(petPosition);
  if (anchor.x !== petPosition.x || anchor.y !== petPosition.y) {
    setAnchor(petPosition);
    setMoved(null);
  }
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const style: React.CSSProperties = place.sheet
    ? {}
    : moved
      ? { left: moved.left, top: moved.top, width: place.width, height: place.height }
      : { left: place.left, right: place.right, top: place.top, width: place.width, height: place.height };
  const showAsk = state.tab === "ask" && state.ask !== null;

  function close() {
    dispatch({ type: "closePanel" });
  }

  // A press anywhere outside the companion (pet, panel, lookup bubble, conjugation table) closes it.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if ((e.target as Element | null)?.closest?.("[data-companion-ui]")) return;
      dispatch({ type: "closePanel" });
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, dispatch]);

  function onHeaderPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (place.sheet || e.button !== 0 || (e.target as Element).closest("button")) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
  }

  function onHeaderPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!d || !rect) return;
    setMoved({
      left: Math.min(Math.max(e.clientX - d.dx, 0), window.innerWidth - rect.width),
      top: Math.min(Math.max(e.clientY - d.dy, 0), window.innerHeight - rect.height),
    });
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label="Sundew companion"
      hidden={!open}
      style={style}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
      className={cn(
        "fixed z-50 flex flex-col overflow-hidden border border-border bg-surface shadow-xl",
        place.sheet ? "inset-x-0 bottom-0 h-[85dvh] rounded-t-2xl" : "rounded-2xl",
        !open && "hidden",
      )}
    >
      <div
        onPointerDown={onHeaderPointerDown}
        onPointerMove={onHeaderPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        style={place.sheet ? undefined : { touchAction: "none" }}
        className={cn("flex select-none items-center gap-1 border-b border-border/60 px-3 py-2", !place.sheet && "cursor-grab active:cursor-grabbing")}
      >
        <TabButton active={!showAsk} onClick={() => dispatch({ type: "openPanel", tab: "dictionary" })}>
          Dictionary
        </TabButton>
        {state.ask && (
          <TabButton active={showAsk} onClick={() => dispatch({ type: "openPanel", tab: "ask" })}>
            Ask
          </TabButton>
        )}
        <button type="button" onClick={close} aria-label="Close" className="ml-auto rounded-md p-1 text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className={cn("min-h-0 flex-1 flex-col", showAsk ? "hidden" : "flex")}>
        <DictionaryTab
          active={open && !showAsk}
          onMarked={notifyMarked}
          onConjugate={(infinitive, surface) => {
            const rect = panelRef.current?.getBoundingClientRect();
            openConjugation(infinitive, surface, { x: rect?.left ?? 16, y: rect?.top ?? 16 });
          }}
        />
      </div>
      {state.ask && (
        <div className={cn("min-h-0 flex-1", !showAsk && "hidden")}>
          {state.ask.locked ? (
            <div className="flex items-start gap-2 p-4 text-sm text-muted-foreground">
              <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Ask the tutor — members only. Tutor answers call paid AI.
            </div>
          ) : (
            <TutorPanel key={state.ask.questionId} questionId={state.ask.questionId} chosen={state.ask.chosen} revealed={state.ask.revealed} />
          )}
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("rounded-md px-2.5 py-1 text-sm font-semibold transition-colors", active ? "bg-accent-soft text-accent" : "text-muted-foreground hover:text-foreground")}
    >
      {children}
    </button>
  );
}

function DictionaryTab({ active, onMarked, onConjugate }: { active: boolean; onMarked: (lemma: string, kind: MarkEvent) => void; onConjugate: (infinitive: string, surface: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ word: string; lookup: DictionaryLookup } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Focus the input whenever the dictionary becomes visible (opening the panel, ⌘K, tab switch).
  useEffect(() => {
    if (active) inputRef.current?.focus();
  }, [active]);

  function search(word: string) {
    const w = word.trim();
    if (!w) return;
    setQuery(w);
    setError(null);
    start(async () => {
      try {
        setResult({ word: w, lookup: await lookupDictionary(w) });
      } catch (err) {
        setError(userErrorMessage(err, "Couldn't look this word up. Try again."));
      }
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        className="border-b border-border/60 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          search(query);
        }}
      >
        <label className="flex h-9 items-center gap-2 rounded-[var(--radius-field)] border border-border bg-surface px-3 focus-within:ring-2 focus-within:ring-primary/40">
          <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={60}
            placeholder="Type a French or English word"
            aria-label="Look up a word"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-subtle-foreground"
          />
          <kbd className="text-[10px] text-subtle-foreground">⌘K</kbd>
        </label>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {pending && <p className="text-sm text-muted-foreground">Looking up…</p>}
        {error && <p className="text-sm text-danger">{error}</p>}
        {!pending && result && (
          <EntryCard
            lookup={result.lookup}
            word={result.word}
            sentence={null}
            attr={NO_SOURCE}
            onLookup={search}
            onConjugate={onConjugate}
            onMarked={onMarked}
            onCreated={(lookup) => setResult((r) => (r ? { ...r, lookup } : r))}
          />
        )}
        {!pending && !result && !error && (
          <p className="text-sm text-muted-foreground">Select a word in French text, or type one here.</p>
        )}
      </div>
    </div>
  );
}
