"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Volume2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useCompanionPage } from "@/components/companion/companion-provider";
import { speakFrench, useTtsSupported } from "@/hooks/use-speech";
import { gradeGapReview, setGapStatus, type GapReviewCard } from "@/lib/actions/vocab-gaps";

const TYPE_LABEL: Record<GapReviewCard["gapType"], string> = {
  recognition: "Unknown",
  listening: "Misheard",
  production: "To reuse",
};

/** Replace the first occurrence of the lemma or surface in the sentence with a blank. */
function blankOut(sentence: string, lemma: string, surface: string): string | null {
  for (const word of [surface, lemma]) {
    const idx = sentence.toLowerCase().indexOf(word.toLowerCase());
    if (idx >= 0) {
      return `${sentence.slice(0, idx)}____${sentence.slice(idx + word.length)}`;
    }
  }
  return null;
}

export type GapReviewSummary = { right: number; wrong: number; promoted: number };

/**
 * Without `onDone` it shows its own empty and end states. With `onDone` (inside a longer
 * session) it calls it once when the last card is done, or at once when there are no cards.
 */
export function GapReviewRunner({
  initialCards,
  onDone,
}: {
  initialCards: GapReviewCard[];
  onDone?: (summary: GapReviewSummary) => void;
}) {
  const [cards] = useState(initialCards);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [answered, setAnswered] = useState<{ correct: boolean } | null>(null);
  const [pendingAnswer, setPendingAnswer] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [summary, setSummary] = useState<GapReviewSummary>({ right: 0, wrong: 0, promoted: 0 });
  const [done, setDone] = useState(index >= cards.length);
  const reportedDone = useRef(false);
  const ttsSupported = useTtsSupported();

  const card = cards[index];
  // Answering review cards: the pet stays put.
  useCompanionPage({ still: true });
  const finished = cards.length === 0 || done;

  useEffect(() => {
    if (!onDone || !finished || reportedDone.current) return;
    reportedDone.current = true;
    onDone(summary);
  }, [onDone, finished, summary]);

  const speak = useCallback(() => {
    if (card) speakFrench(card.lemma);
  }, [card]);

  useEffect(() => {
    if (card?.gapType === "listening" && ttsSupported && !answered) speak();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, ttsSupported]);

  const grade = useCallback(
    async (answer: string) => {
      if (!card || saving || answered) return;
      setSaving(true);
      setSaveError(false);
      setPendingAnswer(answer);
      requestKey.current ??= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      try {
        const result = await gradeGapReview(card.gapId, answer, requestKey.current);
        setAnswered({ correct: result.correct });
        setSummary((s) => ({
          right: s.right + (result.correct ? 1 : 0),
          wrong: s.wrong + (result.correct ? 0 : 1),
          promoted: s.promoted + (result.status === "mastered" ? 1 : 0),
        }));
      } catch {
        setSaveError(true);
      } finally {
        setSaving(false);
      }
    },
    [card, saving, answered],
  );

  function choose(i: number) {
    if (answered || saving || !card) return;
    setChosen(i);
    grade(card.choices[i]);
  }

  function submitProduction() {
    if (answered || saving || !card || !inputValue.trim()) return;
    grade(inputValue);
  }

  function next() {
    if (index + 1 >= cards.length) {
      setDone(true);
      return;
    }
    setIndex((i) => i + 1);
    setChosen(null);
    setInputValue("");
    setAnswered(null);
    setSaveError(false);
    setPendingAnswer(null);
    requestKey.current = null;
  }

  async function markStatus(status: "mastered" | "dismissed") {
    if (!card) return;
    await setGapStatus(card.gapId, status).catch(() => {});
    next();
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (done || !card) return;
      if (e.target instanceof HTMLInputElement) {
        if (e.key === "Enter") {
          if (!answered) submitProduction();
          else next();
        }
        return;
      }
      if (!answered && card.choices.length > 0) {
        const letterIndex = ["a", "b", "c", "d"].indexOf(e.key.toLowerCase());
        if (letterIndex >= 0 && letterIndex < card.choices.length) {
          choose(letterIndex);
          return;
        }
      }
      if (e.key === "Enter" && answered) next();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, answered, saving, inputValue, done]);

  if (finished) {
    if (onDone) return null;
    return cards.length === 0 ? (
      <div className="rounded-xl bg-surface shadow-card px-6 py-10 text-center">
        <p className="text-lg">Nothing to review today</p>
        <p className="mt-1 text-sm text-muted-foreground">Come back when words are due.</p>
        <Link href="/vocabulary" className="mt-4 inline-block text-sm text-accent hover:underline">
          Back to vocabulary
        </Link>
      </div>
    ) : (
      <div className="rounded-xl bg-surface shadow-card px-6 py-10 text-center">
        <p className="text-lg">
          {summary.right} right · {summary.wrong} wrong · {summary.promoted} mastered
        </p>
        <Link href="/vocabulary" className="mt-4 inline-block text-sm text-accent hover:underline">
          Back to vocabulary
        </Link>
      </div>
    );
  }

  const showWordText = card.gapType !== "listening" || !ttsSupported || answered !== null;

  return (
    <div className="space-y-4" data-dict-source="none">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {index + 1} / {cards.length} · {TYPE_LABEL[card.gapType]} · Box {card.box}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => markStatus("mastered")}
            className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-success"
          >
            Mastered
          </button>
          <button
            type="button"
            onClick={() => markStatus("dismissed")}
            className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-danger"
          >
            Dismiss
          </button>
        </div>
      </div>

      <div className="space-y-4 rounded-xl bg-surface shadow-card px-6 py-5">
        {card.gapType === "production" ? (
          <ProductionCard
            card={card}
            answered={answered}
            inputValue={inputValue}
            onChange={setInputValue}
            onSubmit={submitProduction}
            saving={saving}
          />
        ) : (
          <>
            <div className="text-center">
              {card.gapType === "listening" && !answered && (
                <button
                  type="button"
                  onClick={speak}
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground hover:bg-accent/90"
                  aria-label="Listen"
                >
                  <Volume2 className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
              {showWordText && (
                <p className="mt-3 text-2xl">{card.surface}</p>
              )}
            </div>
            <div className="space-y-1.5">
              {card.choices.map((choice, i) => {
                const isCorrect = i === card.answerIndex;
                const isChosen = chosen === i;
                const wrong = answered && isChosen && !isCorrect;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={answered !== null}
                    onClick={() => choose(i)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors",
                      answered && isCorrect
                        ? "border-success/40 bg-success-soft text-success"
                        : wrong
                          ? "border-danger/40 bg-danger-soft text-danger"
                          : answered
                            ? "border-border/60 bg-surface text-foreground"
                            : isChosen
                              ? "border-accent/50 bg-accent-soft text-accent"
                              : "border-border/60 bg-surface text-foreground hover:border-accent/30 hover:bg-accent-soft/40 cursor-pointer",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-medium",
                        answered && isCorrect
                          ? "border-success text-success"
                          : wrong
                            ? "border-danger text-danger"
                            : "border-border",
                      )}
                    >
                      {answered && isCorrect ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : wrong ? (
                        <X className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        String.fromCharCode(65 + i)
                      )}
                    </span>
                    <span>{choice}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {answered && (
          <div className="rounded-lg bg-surface-muted/60 px-3 py-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{card.lemma}</span> — {card.translation}
            {card.examples[0] && <p className="mt-1 text-xs italic">{card.examples[0]}</p>}
          </div>
        )}

        {saveError && (
          <div className="flex items-center justify-between rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
            <span>Could not save your answer.</span>
            <button
              type="button"
              onClick={() => pendingAnswer !== null && grade(pendingAnswer)}
              className="font-medium underline"
            >
              Retry
            </button>
          </div>
        )}

        {answered && (
          <Button onClick={next} className="w-full">
            Next
          </Button>
        )}
      </div>
    </div>
  );
}

function ProductionCard({
  card,
  answered,
  inputValue,
  onChange,
  onSubmit,
  saving,
}: {
  card: GapReviewCard;
  answered: { correct: boolean } | null;
  inputValue: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  saving: boolean;
}) {
  const blanked = card.sentenceContext ? blankOut(card.sentenceContext, card.lemma, card.surface) : null;
  return (
    <div className="space-y-3 text-center">
      <p className="text-2xl">{card.translation}</p>
      {blanked && <p className="text-sm text-muted-foreground">{blanked}</p>}
      {!answered ? (
        <input
          autoFocus
          type="text"
          value={inputValue}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type the French word…"
          className="w-full rounded-[var(--radius-field)] border border-border bg-surface px-3.5 py-2.5 text-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        />
      ) : (
        <p
          className={cn(
            "rounded-lg px-3.5 py-2.5 text-sm font-medium",
            answered.correct ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
          )}
        >
          {answered.correct ? "Correct" : `Correct answer: ${card.lemma}`}
        </p>
      )}
      {!answered && (
        <Button onClick={onSubmit} disabled={saving || !inputValue.trim()} className="w-full">
          Check
        </Button>
      )}
    </div>
  );
}
