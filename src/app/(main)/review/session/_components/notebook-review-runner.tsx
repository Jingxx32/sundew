"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Loader2, Volume2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useFeatureLocked } from "@/components/access-context";
import { useCompanionPage } from "@/components/companion/companion-provider";
import { speakFrench, useTtsSupported } from "@/hooks/use-speech";
import { dismissNote, gradeNotebookCard, type NotebookReviewCard } from "@/lib/actions/tcf-notebook";
import type { TcfGeneratedReviewItem } from "@/lib/db/schema";
import { NOTE_KIND_LABELS } from "@/lib/tcf/display";
import { userErrorMessage } from "@/lib/user-error";
import { TcfMarkdown } from "@/app/tcf/_components/explanation-panel";
import { BLANK, ClozeSentence, FillInCard } from "@/components/review/fill-in-card";
import { hintFor } from "@/lib/vocabulary/word-cloze";

/** `typed` / `hinted` answer a fill-in item; `chosen` a choice item; `selfCorrect` a card without an item. */
type Grade = { chosen: number | null; selfCorrect: boolean | null; typed?: string; hinted?: boolean };

const SLOW = 0.75;
/** The blank a generated fill-in sentence uses (CLOZE_BLANK in tcf/tutor/schemas). */
const CLOZE_BLANK = "___";

/** `chosen` while a generated question is answered with "I don't know": no option is picked. */
const DONT_KNOW = -1;

/**
 * One notebook card at a time: a generated multiple-choice question when there is an item,
 * otherwise the record's title as a recall prompt, its note and a self-grade. A failed save never blocks the session:
 * the learner can retry it or skip the card.
 */
export function NotebookReviewRunner({
  cards,
  items,
  onDone,
}: {
  cards: NotebookReviewCard[];
  items: Record<string, TcfGeneratedReviewItem | null> | "pending";
  onDone: () => void;
}) {
  // Grading revalidates this page; keep the deck the session started with.
  const [deck] = useState(cards);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; accentOnly: boolean } | null>(null);
  const [lastGrade, setLastGrade] = useState<Grade | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const finished = useRef(false);
  const ttsSupported = useTtsSupported();

  const card = deck[index];
  // Cards that came from a TCF question get that question's tutor in the pet's Ask tab.
  const sourceQuestionId = card?.sourceQuestionId ?? null;
  const tcfLocked = useFeatureLocked("tcf");
  const aiLocked = useFeatureLocked("ai");
  const tutorLocked = tcfLocked || aiLocked;
  useCompanionPage({ ask: sourceQuestionId ? { questionId: sourceQuestionId, chosen: null, revealed: true, locked: tutorLocked } : null, still: true });
  const item = items === "pending" || !card ? null : (items[card.noteId] ?? null);
  const cloze = item?.format === "cloze" ? item : null;
  const choice = item && item.format !== "cloze" ? item : null;
  const spoken = card?.kind === "hearing" ? (item?.spoken ?? null) : null;

  useEffect(() => {
    if (spoken && ttsSupported) speakFrench(spoken);
  }, [spoken, ttsSupported, index]);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  };

  useEffect(() => {
    if (deck.length === 0) finish();
  });

  function next() {
    if (index + 1 >= deck.length) {
      finish();
      return;
    }
    setIndex(index + 1);
    setChosen(null);
    setRevealed(false);
    setResult(null);
    setLastGrade(null);
    setError(null);
  }

  async function grade(g: Grade) {
    if (!card || inFlight.current || result) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    setLastGrade(g);
    try {
      const saved = await gradeNotebookCard({
        noteId: card.noteId,
        item,
        chosen: g.chosen === DONT_KNOW ? null : g.chosen,
        typed: g.typed ?? null,
        hinted: g.hinted === true,
        selfCorrect: g.selfCorrect,
      });
      // A self-graded card has already shown its note: move on.
      if (item) setResult({ correct: saved.correct, accentOnly: saved.accentOnly });
      else next();
    } catch (err) {
      setError(userErrorMessage(err, "Could not save your answer."));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function choose(i: number) {
    // inFlight also catches a second key press before the first one re-renders.
    if (!choice || chosen !== null || inFlight.current) return;
    setChosen(i);
    grade({ chosen: i, selfCorrect: null });
  }

  function dontKnow() {
    if (!choice || chosen !== null || inFlight.current) return;
    setChosen(DONT_KNOW);
    grade({ chosen: DONT_KNOW, selfCorrect: false });
  }

  async function dismiss() {
    if (!card || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    // On failure the card simply comes back in a later session.
    await dismissNote(card.noteId).catch(() => {});
    inFlight.current = false;
    setSaving(false);
    next();
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!card || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
      if (target?.closest("[data-companion-ui], [role='dialog']")) return;
      if (choice && chosen === null) {
        const letter = ["a", "b", "c", "d"].indexOf(e.key.toLowerCase());
        if (letter >= 0 && letter < choice.options.length) {
          e.preventDefault();
          choose(letter);
          return;
        }
      }
      // A focused button or link handles Enter itself.
      const handlesEnter = (target instanceof HTMLButtonElement && !target.disabled) || target instanceof HTMLAnchorElement;
      if (e.key === "Enter" && result && !handlesEnter) {
        e.preventDefault();
        next();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (items === "pending") {
    return (
      <div role="status" className="rounded-[24px] border border-border bg-surface px-6 py-10 text-center shadow-card">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" aria-hidden="true" />
        <p className="mt-3 text-sm text-muted-foreground">Preparing notebook questions…</p>
      </div>
    );
  }
  if (!card) return null;

  const pct = Math.round(((index + (result ? 1 : 0)) / Math.max(deck.length, 1)) * 100);

  const back = (
    <div className="rounded-lg bg-surface-muted/60 px-3 py-2 text-sm text-muted-foreground">
      <p className="font-medium text-foreground">{card.point}</p>
      <div className="mt-1">
        <TcfMarkdown>{card.body}</TcfMarkdown>
      </div>
      {card.sourceQuestionId && (
        <Link
          href={`/tcf/review?q=${encodeURIComponent(card.sourceQuestionId)}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block text-xs font-medium text-accent hover:underline"
        >
          Question source{card.sourceLocator ? ` · ${card.sourceLocator}` : ""}
        </Link>
      )}
    </div>
  );

  const errorBar = error && (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
      <span>{error}</span>
      <span className="flex shrink-0 items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => lastGrade && grade(lastGrade)}
          className="font-medium underline"
        >
          Retry
        </button>
        <button type="button" disabled={saving} onClick={next} className="font-medium underline">
          Skip
        </button>
      </span>
    </div>
  );

  return (
    <div className="space-y-4" data-dict-source={sourceQuestionId ? `tcf:${sourceQuestionId}` : "none"}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {index + 1} / {deck.length}
            </span>
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-medium">{NOTE_KIND_LABELS[card.kind]}</span>
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-medium">Box {card.box}</span>
          </div>
          <button
            type="button"
            onClick={dismiss}
            disabled={saving}
            className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
          >
            Dismiss
          </button>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
          <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="space-y-4 rounded-[24px] border border-border bg-surface p-5 shadow-card sm:p-7">
        {cloze ? (
          <>
            <FillInCard
              key={card.noteId}
              instruction={cloze.instruction}
              sentence={cloze.sentence.replace(CLOZE_BLANK, BLANK)}
              en={card.kind === "hearing" && ttsSupported ? null : cloze.en}
              hint={hintFor(cloze.answers[0])}
              audio={
                card.kind === "hearing" && ttsSupported && cloze.spoken
                  ? { onPlay: () => speakFrench(cloze.spoken!), onSlow: () => speakFrench(cloze.spoken!, SLOW) }
                  : undefined
              }
              answered={result !== null}
              disabled={saving}
              onSubmit={(typed, hinted) => grade({ chosen: null, selfCorrect: null, typed, hinted })}
              onDontKnow={() => grade({ chosen: null, selfCorrect: null, typed: "", hinted: false })}
            >
              {result && (
                <div className="space-y-4">
                  <ClozeSentence sentence={cloze.sentence.replace(CLOZE_BLANK, BLANK)} fill={cloze.answers[0]} />
                  <p className="text-[15px] text-muted-foreground">{cloze.en}</p>
                  <p
                    className={cn(
                      "rounded-lg px-3.5 py-2.5 text-sm font-medium",
                      result.correct ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
                    )}
                  >
                    {result.correct
                      ? result.accentOnly
                        ? `Correct · watch the accents: ${cloze.answers[0]}`
                        : "Correct"
                      : `Answer: ${cloze.answers.join(" / ")}`}
                  </p>
                  {back}
                </div>
              )}
            </FillInCard>
            {errorBar}
            {result && (
              <Button onClick={next} size="lg" className="w-full">
                Next
              </Button>
            )}
          </>
        ) : choice ? (
          <>
            {spoken && (
              <div className="text-center">
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => speakFrench(spoken)}
                    className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground transition-colors hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2"
                    aria-label="Listen"
                  >
                    <Volume2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
                {/* Shown once answered (even if the save fails); without a voice, from the start. */}
                {(!ttsSupported || chosen !== null) && <p className="mt-3 text-lg">{spoken}</p>}
              </div>
            )}
            <p className="text-base font-medium">{choice.stem}</p>
            <div className="space-y-2">
              {choice.options.map((option, i) => {
                const isCorrect = i === choice.answer;
                const isChosen = chosen === i;
                const wrong = result && isChosen && !isCorrect;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={chosen !== null}
                    onClick={() => choose(i)}
                    className={cn(
                      "flex min-h-[48px] w-full items-center gap-3 rounded-[16px] border px-4 py-3 text-left text-[15px] leading-snug transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                      result && isCorrect
                        ? "border-success/40 bg-success-soft text-success"
                        : wrong
                          ? "border-danger/40 bg-danger-soft text-danger"
                          : result
                            ? "border-border/60 bg-surface text-foreground"
                            : isChosen
                              ? "border-accent/50 bg-accent-soft text-accent"
                              : chosen !== null
                                ? "border-border/60 bg-surface text-foreground"
                                : "border-border/60 bg-surface text-foreground hover:border-accent/30 hover:bg-accent-soft/40 cursor-pointer",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold",
                        result && isCorrect ? "border-success text-success" : wrong ? "border-danger text-danger" : "border-border bg-surface-muted",
                      )}
                    >
                      {result && isCorrect ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : wrong ? (
                        <X className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        String.fromCharCode(65 + i)
                      )}
                    </span>
                    <span>{option}</span>
                  </button>
                );
              })}
            </div>
            {chosen === null && (
              <Button variant="outline" size="lg" onClick={dontKnow} className="w-full">
                I don&rsquo;t know
              </Button>
            )}
            {saving && chosen !== null && !result && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Saving…
              </p>
            )}
            {result && (
              <p
                className={cn(
                  "rounded-lg px-3.5 py-2.5 text-sm font-medium",
                  result.correct ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
                )}
              >
                {result.correct
                  ? "Correct"
                  : chosen === DONT_KNOW
                    ? `Not yet: the answer is ${String.fromCharCode(65 + choice.answer)}`
                    : "Incorrect"}
              </p>
            )}
            {result && back}
            {errorBar}
            {result && (
              <Button onClick={next} size="lg" className="w-full">
                Next
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="text-lg">Do you remember: {card.point}?</p>
            {!revealed ? (
              <Button onClick={() => setRevealed(true)} size="lg" className="w-full">
                Show note
              </Button>
            ) : (
              <>
                {back}
                {errorBar}
                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    size="lg"
                    disabled={saving || error !== null}
                    onClick={() => grade({ chosen: null, selfCorrect: true })}
                  >
                    I knew it
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    disabled={saving || error !== null}
                    onClick={() => grade({ chosen: null, selfCorrect: false })}
                  >
                    I didn&rsquo;t know
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
