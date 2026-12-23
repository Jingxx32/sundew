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
import { PetSprite } from "./pet-sprite";
import { panelPlacement } from "./state";

const NO_SOURCE = { source: null, skill: null } as const;

/**
 * The pet's panel: a typed dictionary, and Ask (the TCF tutor) on question and review
 * pages. It stays mounted while a page has an Ask target and smoothly hides when closed,
 * so a streaming tutor answer keeps going.
 */
export function CompanionPanel({ petPosition, open }: { petPosition: { x: number; y: number }; open: boolean }) {
  const { state, dispatch, notifyMarked, openConjugation } = useCompanion();
  const panelRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const place = panelPlacement(petPosition, viewport);
  // Where the learner dragged the panel by its header. Moving the pet puts it back beside the pet.
  const [moved, setMoved] = useState<{ left: number; top: number } | null>(null);
  const [anchor, setAnchor] = useState(petPosition);
  if (anchor.x !== petPosition.x || anchor.y !== petPosition.y) {
    setAnchor(petPosition);
    setMoved(null);
  }
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  // Swipe-down gesture state for closing the mobile bottom sheet smoothly.
  const sheetSwipe = useRef<{ startY: number } | null>(null);
  const [sheetOffset, setSheetOffset] = useState(0);

  const style: React.CSSProperties = place.sheet
    ? sheetOffset > 0
      ? { transform: `translateY(${sheetOffset}px)`, transition: "none" }
      : {}
    : moved
      ? { left: moved.left, top: moved.top, width: place.width, height: place.height }
      : { left: place.left, right: place.right, top: place.top, width: place.width, height: place.height };
  const showAsk = state.tab === "ask" && state.ask !== null;

  function close() {
    if (document.activeElement instanceof HTMLElement && panelRef.current?.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    setSheetOffset(0);
    dispatch({ type: "closePanel" });
  }

  useEffect(() => {
    if (!open && document.activeElement instanceof HTMLElement && panelRef.current?.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }, [open]);

  // Lock background page scroll while the mobile bottom sheet is open so iOS doesn't rubber-band behind it.
  useEffect(() => {
    if (!open || !place.sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, place.sheet]);

  // On desktop, Dictionary closes on outside press, whereas AI Tutor stays open so learners can
  // scroll, expand explanations, or switch passage tabs while cross-referencing the tutor's answer.
  useEffect(() => {
    if (!open || (!place.sheet && showAsk)) return;
    function onPointerDown(e: PointerEvent) {
      if ((e.target as Element | null)?.closest?.("[data-companion-ui]")) return;
      dispatch({ type: "closePanel" });
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, place.sheet, showAsk, dispatch]);

  function onHeaderPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest("button")) return;
    if (place.sheet) {
      e.currentTarget.setPointerCapture(e.pointerId);
      sheetSwipe.current = { startY: e.clientY };
      return;
    }
    if (e.button !== 0) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
  }

  function onHeaderPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (place.sheet) {
      const s = sheetSwipe.current;
      if (!s) return;
      setSheetOffset(Math.max(0, e.clientY - s.startY));
      return;
    }
    const d = drag.current;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!d || !rect) return;
    setMoved({
      left: Math.min(Math.max(e.clientX - d.dx, 0), window.innerWidth - rect.width),
      top: Math.min(Math.max(e.clientY - d.dy, 0), window.innerHeight - rect.height),
    });
  }

  function onHeaderPointerUp() {
    drag.current = null;
    if (sheetSwipe.current) {
      sheetSwipe.current = null;
      if (sheetOffset > 96) close();
      else setSheetOffset(0);
    }
  }

  return (
    <>
      {place.sheet && (
        <div
          aria-hidden="true"
          onClick={close}
          className={cn(
            "fixed inset-0 z-[58] bg-foreground/30 backdrop-blur-[2px] transition-opacity duration-200",
            open ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        />
      )}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={place.sheet ? "true" : "false"}
        aria-label="Sundew companion"
        inert={!open}
        style={style}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            close();
          }
        }}
        className={cn(
          "fixed z-[59] flex flex-col overflow-hidden border border-border bg-surface shadow-2xl transition-[transform,opacity] duration-200 ease-out",
          place.sheet
            ? "inset-x-0 bottom-0 h-[82dvh] max-h-[calc(100dvh-2.5rem)] rounded-t-[24px] pb-[env(safe-area-inset-bottom)]"
            : "z-50 rounded-2xl",
          open
            ? "translate-y-0 scale-100 opacity-100"
            : place.sheet
              ? "pointer-events-none translate-y-full opacity-0"
              : "pointer-events-none scale-95 opacity-0",
        )}
      >
        <div
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          style={{ touchAction: "none" }}
          className={cn(
            "select-none border-b border-border/60 px-3.5 pb-2.5 pt-2",
            !place.sheet && "cursor-grab pt-2.5 active:cursor-grabbing",
          )}
        >
          {place.sheet && (
            <div className="mb-2 flex justify-center" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-border" />
            </div>
          )}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-full bg-surface-muted p-1">
              {state.ask && (
                <TabButton active={showAsk} onClick={() => dispatch({ type: "openPanel", tab: "ask" })}>
                  <span className="size-4 shrink-0">
                    <PetSprite mood="idle" facing="right" shadow={false} animated={false} />
                  </span>
                  AI Tutor
                </TabButton>
              )}
              <TabButton active={!showAsk} onClick={() => dispatch({ type: "openPanel", tab: "dictionary" })}>
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Dictionary
              </TabButton>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className={cn("min-h-0 flex-1 flex-col", showAsk ? "hidden" : "flex")}>
          <DictionaryTab
            active={open && !showAsk && !place.sheet}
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
              <div className="flex items-start gap-2.5 p-5 text-sm leading-relaxed text-muted-foreground">
                <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent" />
                Ask the tutor — members only. Tutor answers call paid AI.
              </div>
            ) : (
              <TutorPanel
                key={state.ask.questionId}
                questionId={state.ask.questionId}
                chosen={state.ask.chosen}
                revealed={state.ask.revealed}
                avatarActs={place.sheet}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:text-sm",
        active ? "bg-surface text-accent shadow-2xs" : "text-muted-foreground hover:text-foreground",
      )}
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

  // Focus the input on desktop when opening Dictionary; on phones wait for a tap so the keyboard doesn't jump up.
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
        <label className="flex h-10 items-center gap-2 rounded-[var(--radius-field)] border border-border bg-surface px-3.5 focus-within:ring-2 focus-within:ring-primary/40 sm:h-9 sm:px-3">
          <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={60}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            placeholder="Type a French or English word…"
            aria-label="Look up a word"
            className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground sm:text-sm"
          />
          <kbd className="hidden text-xs text-muted-foreground sm:inline">⌘K</kbd>
        </label>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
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
          <p className="text-sm text-muted-foreground">Tap a word in French text, or type one here.</p>
        )}
      </div>
    </div>
  );
}
