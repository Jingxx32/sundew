"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { BookmarkPlus, ExternalLink, RefreshCw, X } from "lucide-react";
import {
  resolveLookup,
  reexplainInContext,
} from "@/lib/actions/vocabulary";
import { addWordToNotebook } from "@/lib/actions/notebook-words";
import type { LookupSource } from "@/lib/vocabulary/types";
import type { LookupResult } from "@/lib/ai/lookup";
import { useTextSelection } from "@/hooks/use-text-selection";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import { MembersOnlyNote } from "@/components/members-only-note";
import { useFeatureLocked } from "@/components/access-context";
import { cn } from "@/lib/utils";
import { userErrorMessage } from "@/lib/user-error";

type State =
  | { phase: "hidden" }
  | { phase: "loading"; word: string; x: number; y: number }
  | { phase: "locked"; word: string; x: number; y: number }
  | { phase: "error"; word: string; message: string; x: number; y: number }
  | {
      phase: "ready";
      lemma: string;
      word: string;
      result: LookupResult;
      x: number;
      y: number;
      sentence: string;
    };

export function WordLookupPopover({
  containerRef,
  source,
  savedLemmas,
  onSaved,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  source: LookupSource;
  savedLemmas: string[];
  onSaved: (lemma: string) => void;
}) {
  const [state, setState] = useState<State>({ phase: "hidden" });
  const [, startTransition] = useTransition();
  const popoverRef = useRef<HTMLDivElement>(null);

  const onSelect = useCallback(
    (sel: { text: string; sentenceContext: string; rect: DOMRect } | null) => {
      if (!sel) return setState({ phase: "hidden" });
      const x = Math.min(sel.rect.left + sel.rect.width / 2, window.innerWidth - 320);
      const y = sel.rect.bottom + window.scrollY + 8;
      const requested = sel.text;
      setState({ phase: "loading", word: requested, x, y });
      startTransition(async () => {
        try {
          const outcome = await resolveLookup(requested, sel.sentenceContext, source);
          if (outcome.status === "locked") {
            setState((p) => (p.phase !== "hidden" && p.word === requested ? { phase: "locked", word: requested, x, y } : p));
            return;
          }
          const { lemma, result } = outcome;
          // Ignore a stale response if the user has since selected another word.
          setState((p) =>
            p.phase !== "hidden" && p.word === requested
              ? {
                  phase: "ready",
                  lemma,
                  word: requested,
                  result,
                  x,
                  y,
                  sentence: sel.sentenceContext,
                }
              : p,
          );
        } catch (err) {
          // Only report it if this word is still the one on screen.
          const message = userErrorMessage(err, "This look-up failed. Try again.");
          setState((p) =>
            p.phase !== "hidden" && p.word === requested ? { phase: "error", word: requested, message, x, y } : p,
          );
        }
      });
    },
    [source],
  );

  useTextSelection(containerRef, onSelect, popoverRef);

  if (state.phase === "hidden") return null;

  const { word, x, y } = state;

  return (
    <div
      ref={popoverRef}
      style={{ position: "absolute", left: x, top: y, transform: "translateX(-50%)" }}
      className="z-50 w-80 rounded-2xl border border-border bg-surface shadow-xl"
      onMouseDown={(e) => e.preventDefault()} // prevent selection loss
    >
      {state.phase === "loading" ? (
        <LoadingSkeleton word={word} onClose={() => setState({ phase: "hidden" })} />
      ) : state.phase === "locked" ? (
        <div className="space-y-3 p-4 text-sm">
          <div className="flex items-start justify-between gap-2">
            <span className="text-base font-semibold">{word}</span>
            <button type="button" onClick={() => setState({ phase: "hidden" })} aria-label="Close word lookup" className="shrink-0 rounded-md text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="text-muted-foreground">Look-ups outside the sample texts need an invite code.</p>
          <MembersOnlyNote feature="lookup" />
        </div>
      ) : state.phase === "error" ? (
        <div className="space-y-3 p-4 text-sm">
          <div className="flex items-start justify-between gap-2">
            <span className="text-base font-semibold">{word}</span>
            <button type="button" onClick={() => setState({ phase: "hidden" })} aria-label="Close word lookup" className="shrink-0 rounded-md text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="text-muted-foreground">{state.message}</p>
        </div>
      ) : (
        <LookupCard
          lemma={state.lemma}
          word={word}
          result={state.result}
          sentence={state.sentence}
          documentId={source.type === "reading" ? source.documentId : null}
          savedLemmas={savedLemmas}
          onSaved={onSaved}
          onClose={() => setState({ phase: "hidden" })}
        />
      )}
    </div>
  );
}

function LoadingSkeleton({ word, onClose }: { word: string; onClose: () => void }) {
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-base font-semibold">{word}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close word lookup"
          className="shrink-0 rounded-md text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="space-y-2 animate-pulse">
        {[40, 64, 48, 80, 56].map((w, i) => (
          <div key={i} className="h-3 rounded bg-surface-muted" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}

function LookupCard({
  lemma,
  word,
  result,
  sentence,
  documentId,
  savedLemmas,
  onSaved,
  onClose,
}: {
  lemma: string;
  word: string;
  result: LookupResult;
  sentence: string;
  /** Library document the word was found in; Add to notebook needs it. */
  documentId: string | null;
  savedLemmas: string[];
  onSaved: (lemma: string) => void;
  onClose: () => void;
}) {
  const level = result.level as CefrLevel;
  const isSaved = savedLemmas.includes(lemma);
  const [inContext, setInContext] = useState(result.in_context);
  const [isReexplaining, startReexplain] = useTransition();
  const [reexplainError, setReexplainError] = useState<string | null>(null);
  const [isSaving, startSave] = useTransition();
  const [saveError, setSaveError] = useState<string | null>(null);
  const reexplainLocked = useFeatureLocked("lookup");
  const notebookLocked = useFeatureLocked("notebook");
  const gloss = result.lemma_translation || result.translation;
  // The selection's own reading ("tasted") when it adds something to the gloss ("to taste").
  const here = result.translation && result.translation.trim().toLowerCase() !== gloss.trim().toLowerCase() ? result.translation : null;

  function handleSave() {
    if (!documentId) return;
    setSaveError(null);
    startSave(async () => {
      try {
        await addWordToNotebook({ lemma, documentId });
        onSaved(lemma);
      } catch (err) {
        setSaveError(userErrorMessage(err, "Couldn't add to notebook. Try again."));
      }
    });
  }

  function handleReexplain() {
    setReexplainError(null);
    startReexplain(async () => {
      try {
        const ic = await reexplainInContext(lemma, sentence);
        setInContext(ic);
      } catch (err) {
        // Keep the existing text; say why nothing changed.
        setReexplainError(userErrorMessage(err, "Couldn't re-explain this time. Try again."));
      }
    });
  }

  return (
    <div className="p-4 space-y-3 text-sm">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-base font-semibold text-foreground">{word}</div>
          <div className="text-xs text-muted-foreground mt-0.5">{result.pos}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Chip className={cn("ring-0 text-[10px] py-0", CEFR_CHIP_CLASSES[level])}>
            {level}
          </Chip>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close word lookup"
            className="rounded-md text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <Divider />

      {/* Translation: the lemma's gloss, plus how this selection reads here */}
      <Section label="Translation">
        <p className="text-foreground">{gloss}</p>
        {here && <p className="mt-0.5 text-xs text-muted-foreground">Here: {here}</p>}
      </Section>

      <Divider />

      {/* In this context — a saved explanation fits only its own sentence, so a new
          sentence starts empty and the learner asks for one. */}
      {(inContext || !reexplainLocked) && (
        <>
          <Section label="In this context">
            {inContext && <p className="text-foreground">{inContext}</p>}
            {!reexplainLocked && (
            <button
              onClick={handleReexplain}
              disabled={isReexplaining}
              className="mt-1 inline-flex items-center gap-1 rounded-md text-[11px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3 w-3", isReexplaining && "animate-spin")} />
              {inContext ? "Re-explain in this sentence" : "Explain in this sentence"}
            </button>
            )}
            {reexplainError && <p className="mt-1 text-[11px] text-danger">{reexplainError}</p>}
          </Section>

          <Divider />
        </>
      )}

      {/* Examples */}
      <Section label="Examples">
        <ul className="space-y-1">
          {result.examples.map((ex, i) => (
            <li key={i} className="text-foreground italic">
              {ex}
            </li>
          ))}
        </ul>
      </Section>

      <Divider />

      {/* Actions */}
      <div className="flex items-center gap-2 pt-0.5">
        <Button
          size="sm"
          variant={isSaved ? "soft" : "outline"}
          className="flex-1"
          onClick={handleSave}
          disabled={isSaved || isSaving || notebookLocked || !documentId}
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          {isSaved ? "In notebook" : "+ Add to notebook"}
        </Button>
        <Button size="sm" variant="ghost" asChild>
          <a
            href={`https://www.wordreference.com/fren/${encodeURIComponent(word)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Dict
          </a>
        </Button>
      </div>
      {notebookLocked && !isSaved && <MembersOnlyNote feature="notebook" />}
      {saveError && (
        <p role="alert" className="text-xs text-danger">
          {saveError}
        </p>
      )}
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-[10px] uppercase tracking-wider text-accent font-medium">{label}</div>
      {children}
    </div>
  );
}

function Divider() {
  return <div className="border-t border-border/50" />;
}
