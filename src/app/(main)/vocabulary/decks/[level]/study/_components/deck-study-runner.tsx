"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  Headphones,
  Loader2,
  Repeat,
  Snail,
  Sparkles,
  Volume2,
} from "lucide-react";
import type { CefrLevel } from "@/lib/cefr";
import { getDeckStudySession, gradeDeckCard } from "@/lib/actions/vocab-decks";
import {
  formatPosBadge,
  nextGoodLabel,
  type DeckCardRating,
  type DeckStudyCard,
} from "@/lib/vocabulary/deck-card";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ConjugationPanel } from "@/components/dictionary/conjugation-panel";
import { Dialog, DialogOverlay } from "@/components/ui/dialog";
import { playRecording } from "@/components/dictionary/pronounce";
import { speakFrench } from "@/hooks/use-speech";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { userErrorMessage } from "@/lib/user-error";

function playCardAudio(card: DeckStudyCard, slow = false) {
  if (slow) {
    speakFrench(card.lemma, 0.75);
    return;
  }
  if (card.audioUrl) {
    playRecording(card.audioUrl, card.lemma);
  } else {
    speakFrench(card.lemma, 1);
  }
}

export function DeckStudyRunner({
  level,
  mode,
  packNumber,
  initialCards,
}: {
  level: CefrLevel;
  mode: "learn" | "review";
  packNumber?: number;
  initialCards: DeckStudyCard[];
}) {
  const slug = level.toLowerCase();
  const [cards, setCards] = useState<DeckStudyCard[]>(initialCards);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [listeningFirst, setListeningFirst] = useState(false);
  const [conjugationOpen, setConjugationOpen] = useState(false);
  const [stats, setStats] = useState({ good: 0, hard: 0, again: 0, known: 0 });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isLoadingNext, startNextBatch] = useTransition();

  const card = cards[index] ?? null;
  const total = cards.length;
  const done = index >= total;

  // Auto-play audio when card changes in listening-first mode
  useEffect(() => {
    if (!card || !listeningFirst || revealed) return;
    playCardAudio(card, false);
  }, [card, listeningFirst, revealed]);

  const handleLoadNextBatch = useCallback(() => {
    if (isLoadingNext) return;
    setError(null);
    startNextBatch(async () => {
      try {
        const nextCards = await getDeckStudySession({
          level,
          mode,
          packNumber: mode === "learn" ? undefined : packNumber,
        });
        setCards(nextCards);
        setIndex(0);
        setRevealed(false);
        setConjugationOpen(false);
        setStats({ good: 0, hard: 0, again: 0, known: 0 });
      } catch (err) {
        setError(userErrorMessage(err, "Could not load the next batch. Please try again."));
      }
    });
  }, [isLoadingNext, level, mode, packNumber]);

  const handleGrade = useCallback(
    (rating: DeckCardRating) => {
      if (!card || isPending) return;
      setError(null);
      const currentId = card.deckEntryId;
      startTransition(async () => {
        try {
          await gradeDeckCard({ deckEntryId: currentId, rating });
          setStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
          setRevealed(false);
          setConjugationOpen(false);
          setIndex((i) => i + 1);
        } catch (err) {
          setError(userErrorMessage(err, "Could not save progress. Please try again."));
        }
      });
    },
    [card, isPending],
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!card || done) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (conjugationOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          setConjugationOpen(false);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        playCardAudio(card, false);
        return;
      }
      if (e.key === "k" || e.key === "K" || e.key === "4") {
        e.preventDefault();
        handleGrade("known");
        return;
      }
      if (!revealed) {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          setRevealed(true);
        }
        return;
      }
      if (e.key === "1") {
        e.preventDefault();
        handleGrade("again");
      } else if (e.key === "2") {
        e.preventDefault();
        handleGrade("hard");
      } else if (e.key === "3" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        handleGrade("good");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, done, revealed, conjugationOpen, handleGrade]);

  if (total === 0) {
    return (
      <div className="rounded-[20px] border border-border bg-surface p-8 text-center shadow-card">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-success">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-extrabold tracking-[-0.025em]">
          {mode === "review" ? `No ${level} cards due` : `No new words left here`}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mode === "review"
            ? "You are all caught up on your scheduled reviews for this level."
            : packNumber
              ? `You have already started or marked every word in Pack ${packNumber}.`
              : `You have gone through every new word in ${level}.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {mode === "review" && (
            <Button asChild>
              <Link href={`/vocabulary/decks/${slug}/study?mode=learn`}>
                Learn new {level} words
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href={`/vocabulary/decks/${slug}`}>Back to {level} deck</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (done) {
    const studied = stats.good + stats.hard + stats.again + stats.known;
    return (
      <div className="rounded-[20px] border border-border bg-surface p-8 text-center shadow-card">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Sparkles className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-extrabold tracking-[-0.025em]">
          Session complete
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You finished {studied} {level} {studied === 1 ? "word" : "words"}.
        </p>

        <div className="mx-auto mt-6 grid max-w-md grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-surface-muted px-2 py-3">
            <p className="text-lg font-bold text-foreground tabular-nums">{stats.good}</p>
            <p className="text-xs text-muted-foreground">Good</p>
          </div>
          <div className="rounded-xl bg-surface-muted px-2 py-3">
            <p className="text-lg font-bold text-foreground tabular-nums">{stats.hard}</p>
            <p className="text-xs text-muted-foreground">Hard</p>
          </div>
          <div className="rounded-xl bg-surface-muted px-2 py-3">
            <p className="text-lg font-bold text-foreground tabular-nums">{stats.again}</p>
            <p className="text-xs text-muted-foreground">Again</p>
          </div>
          <div className="rounded-xl bg-surface-muted px-2 py-3">
            <p className="text-lg font-bold text-success tabular-nums">{stats.known}</p>
            <p className="text-xs text-muted-foreground">Known</p>
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger">
            {error}
          </div>
        )}

        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Button size="lg" onClick={handleLoadNextBatch} disabled={isLoadingNext}>
            {isLoadingNext ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading…
              </>
            ) : (
              <>
                {mode === "review" ? "Continue reviewing" : "Learn next batch"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href={`/vocabulary/decks/${slug}`}>Back to {level} deck</Link>
          </Button>
        </div>
      </div>
    );
  }

  const progressPct = Math.round((index / total) * 100);
  const goodInterval = nextGoodLabel(card.box);

  return (
    <div className="space-y-4">
      {/* Progress & controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-foreground tabular-nums">
            {index + 1} / {total}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {card.status === null ? "New" : `Box ${card.box}`} · Pack {card.packNumber}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setListeningFirst((v) => !v)}
            aria-pressed={listeningFirst}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
              listeningFirst
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-muted-foreground hover:text-foreground",
            )}
          >
            <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
            Listening-first
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleGrade("known")}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
            title="Skip permanently (shortcut: K or 4)"
          >
            Already know
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div
        role="progressbar"
        aria-valuenow={index}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label={`Card ${index + 1} of ${total}`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className="h-full bg-primary transition-[width] duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Main Flashcard */}
      <div
        data-dict-source="none"
        className="rounded-[24px] border border-border bg-surface p-5 shadow-card sm:p-7"
      >
        {/* Top metadata pills */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-semibold text-foreground">
              {formatPosBadge(card.pos, card.gender)}
            </span>
            <span className="inline-flex items-center gap-1" title="TCF Listening questions">
              <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
              {card.listeningCount}
            </span>
            <span className="inline-flex items-center gap-1" title="TCF Reading questions">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {card.readingCount}
            </span>
            {card.inUserLookups && (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">
                Previously looked up
              </span>
            )}
          </div>
          <span className="tabular-nums">Rank #{card.rank}</span>
        </div>

        {/* Prompt area */}
        <div className={cn("text-center", revealed ? "py-1.5" : "py-4")}>
          {listeningFirst && !revealed ? (
            <div className="space-y-4 py-4">
              <p className="text-sm font-medium text-muted-foreground">
                Listen and recall the word and meaning
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => playCardAudio(card, false)}
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  Play audio
                </Button>
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  onClick={() => playCardAudio(card, true)}
                >
                  <Snail className="h-4 w-4" aria-hidden="true" />
                  Slow
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <h2
                lang="fr"
                className="font-display text-[32px] font-extrabold leading-tight tracking-[-0.025em] text-foreground sm:text-[40px]"
              >
                {card.lemma}
              </h2>
              {card.ipa && (
                <p className="font-mono text-sm text-muted-foreground">{card.ipa}</p>
              )}
              <div className="flex items-center justify-center gap-2 pt-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  onClick={() => playCardAudio(card, false)}
                  aria-label="Play pronunciation"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  Listen
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => playCardAudio(card, true)}
                  aria-label="Play pronunciation slowly"
                >
                  <Snail className="h-4 w-4" aria-hidden="true" />
                  Slow
                </Button>
                {card.pos === "verb" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConjugationOpen(true)}
                    aria-label={`View conjugations for ${card.lemma}`}
                  >
                    <Repeat className="h-4 w-4" aria-hidden="true" />
                    Conjugation
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Reveal or Answer section */}
        {!revealed ? (
          <div className="mt-5 flex flex-col items-center gap-2 border-t border-border pt-5">
            <Button
              type="button"
              size="lg"
              className="w-full sm:w-auto sm:min-w-[200px]"
              onClick={() => setRevealed(true)}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Show answer
            </Button>
            <span className="text-xs text-muted-foreground">
              Space to flip · R to replay audio · K to mark known
            </span>
          </div>
        ) : (
          <div className="mt-4 space-y-4 border-t border-border pt-4">
            {/* Meaning */}
            <div>
              <p className="text-xl font-bold text-foreground sm:text-2xl">
                {card.primaryGloss || "No gloss available"}
              </p>
              {card.secondaryGlosses.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {card.secondaryGlosses.map((g, i) => (
                    <li key={i}>• {g}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Examples */}
            {card.examples.length > 0 && (
              <div className="space-y-2.5 rounded-xl bg-surface-muted/60 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Examples
                </p>
                {card.examples.map((ex, i) => (
                  <div key={i} className="space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        lang="fr"
                        onClick={() => {
                          if (window.getSelection()?.toString()) return;
                          speakFrench(ex.fr, 0.95);
                        }}
                        className="cursor-pointer font-serif text-[15px] leading-relaxed text-foreground transition-colors hover:text-accent"
                        title="Click to listen"
                      >
                        {ex.fr}
                      </p>
                      <button
                        type="button"
                        onClick={() => speakFrench(ex.fr, 0.95)}
                        aria-label="Read example aloud"
                        className="mt-0.5 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {ex.en && <p className="text-sm text-muted-foreground">{ex.en}</p>}
                  </div>
                ))}
              </div>
            )}

            {/* Collocations & Synonyms */}
            {(card.collocations.length > 0 || card.synonyms.length > 0) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {card.collocations.length > 0 && (
                  <div className="rounded-xl border border-border p-3.5">
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Common phrases
                    </p>
                    <ul className="space-y-1 text-sm">
                      {card.collocations.map((c, i) => (
                        <li key={i}>
                          <span lang="fr" className="font-medium text-foreground">
                            {c.fr}
                          </span>
                          {c.en && (
                            <span className="text-muted-foreground"> — {c.en}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {card.synonyms.length > 0 && (
                  <div className="rounded-xl border border-border p-3.5">
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Synonyms
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {card.synonyms.map((syn) => (
                        <span
                          key={syn}
                          lang="fr"
                          className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-foreground"
                        >
                          {syn}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Rating buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => handleGrade("again")}
                className="flex h-auto flex-col gap-0.5 rounded-2xl py-2.5"
              >
                <span className="text-sm font-semibold">Again</span>
                <span className="text-xs tabular-nums text-muted-foreground">1 · Box 1 (1d)</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => handleGrade("hard")}
                className="flex h-auto flex-col gap-0.5 rounded-2xl py-2.5"
              >
                <span className="text-sm font-semibold">Hard</span>
                <span className="text-xs tabular-nums text-muted-foreground">2 · Tomorrow</span>
              </Button>
              <Button
                type="button"
                variant="default"
                disabled={isPending}
                onClick={() => handleGrade("good")}
                className="flex h-auto flex-col gap-0.5 rounded-2xl py-2.5"
              >
                <span className="text-sm font-semibold">Good</span>
                <span className="text-xs tabular-nums opacity-85">3 · {goodInterval}</span>
              </Button>
              <Button
                type="button"
                variant="soft"
                disabled={isPending}
                onClick={() => handleGrade("known")}
                className="flex h-auto flex-col gap-0.5 rounded-2xl py-2.5"
              >
                <span className="text-sm font-semibold">Already know</span>
                <span className="text-xs tabular-nums text-muted-foreground">4 · Skip</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      {card.pos === "verb" && (
        <Dialog open={conjugationOpen} onOpenChange={setConjugationOpen}>
          <DialogPrimitive.Portal>
            <DialogOverlay />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed inset-x-0 bottom-0 z-50 outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2"
            >
              <DialogPrimitive.Title className="sr-only">
                Conjugation of {card.lemma}
              </DialogPrimitive.Title>
              <ConjugationPanel
                infinitive={card.lemma}
                surface={card.lemma}
                onClose={() => setConjugationOpen(false)}
              />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </Dialog>
      )}
    </div>
  );
}
