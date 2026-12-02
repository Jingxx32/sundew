"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { LockKeyhole, Search, X } from "lucide-react";
import { lookupDictionary, type DictionaryLookup } from "@/lib/actions/dictionary";
import { TutorPanel } from "@/app/tcf/_components/tutor-panel";
import { EntryCard } from "@/components/dictionary/entry-card";
import { userErrorMessage } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { useCompanion } from "./companion-provider";
import { PET_SIZE } from "./state";

const PANEL_W = 380;
const NO_SOURCE = { source: null, skill: null } as const;

/** The pet's panel: a typed dictionary, and Ask (the TCF tutor) on question and review pages. */
export function CompanionPanel({ petPosition }: { petPosition: { x: number; y: number } }) {
  const { state, dispatch, notifyMarked, openConjugation } = useCompanion();
  const panelRef = useRef<HTMLDivElement>(null);
  // Open toward the middle of the screen from wherever the pet sits. The panel renders
  // only after the pet has a position, so `window` is always there.
  const right = petPosition.x + PET_SIZE / 2 > window.innerWidth / 2;
  const below = petPosition.y + PET_SIZE / 2 < window.innerHeight / 2;
  const placement: React.CSSProperties = {
    width: PANEL_W,
    height: "min(560px, calc(100dvh - 6rem))",
    ...(right ? { right: Math.max(16, window.innerWidth - petPosition.x - PET_SIZE) } : { left: Math.max(16, petPosition.x) }),
    ...(below ? { top: petPosition.y + PET_SIZE + 8 } : { bottom: Math.max(16, window.innerHeight - petPosition.y + 8) }),
  };

  function close() {
    dispatch({ type: "closePanel" });
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label="Sundew companion"
      style={placement}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
      className="fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
    >
      <div className="flex items-center gap-1 border-b border-border/60 px-3 py-2">
        <TabButton active={state.tab === "dictionary"} onClick={() => dispatch({ type: "openPanel", tab: "dictionary" })}>
          Dictionary
        </TabButton>
        {state.ask && (
          <TabButton active={state.tab === "ask"} onClick={() => dispatch({ type: "openPanel", tab: "ask" })}>
            Ask
          </TabButton>
        )}
        <button type="button" onClick={close} aria-label="Close" className="ml-auto rounded-md p-1 text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {state.tab === "dictionary" || !state.ask ? (
        <DictionaryTab onMarked={notifyMarked} onConjugate={(infinitive, surface) => {
          const rect = panelRef.current?.getBoundingClientRect();
          openConjugation(infinitive, surface, { x: rect?.left ?? 16, y: rect?.top ?? 16 });
        }} />
      ) : state.ask.locked ? (
        <div className="flex items-start gap-2 p-4 text-sm text-muted-foreground">
          <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Ask the tutor — members only. Tutor answers call paid AI.
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <TutorPanel key={state.ask.questionId} questionId={state.ask.questionId} chosen={state.ask.chosen} revealed={state.ask.revealed} />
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

function DictionaryTab({ onMarked, onConjugate }: { onMarked: (lemma: string, kind: "save" | "recognition" | "listening" | "production") => void; onConjugate: (infinitive: string, surface: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ word: string; lookup: DictionaryLookup } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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
