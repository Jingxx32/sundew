"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, TriangleAlert, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BLANK, ClozeSentence, FillInCard } from "@/components/review/fill-in-card";
import { useCompanionPage } from "@/components/companion/companion-provider";
import { speakFrench, useTtsSupported } from "@/hooks/use-speech";
import { gradeGapReview, setGapStatus, type GapReviewCard, type GapReviewResult } from "@/lib/actions/vocab-gaps";

export type GapReviewSummary = { right: number; wrong: number; promoted: number };

const SLOW = 0.75;

const newRequestKey = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

/**
 * Word review, one fill-in card at a time. Without `onDone` it shows its own empty and end
 * states. With `onDone` (inside a longer session) it calls it once when the last card is done,
 * or at once when there are no cards.
 */
export function GapReviewRunner({
  initialCards,
  onDone,
}: {
  initialCards: GapReviewCard[];
  onDone?: (summary: GapReviewSummary) => void;
}) {
  // Grading revalidates this page; keep the deck the session started with.
  const [cards] = useState(initialCards);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<GapReviewResult | null>(null);
  const [given, setGiven] = useState<string>("");
  const [pending, setPending] = useState<{ answer: string; hinted: boolean } | null>(null);
  const requestKey = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [summary, setSummary] = useState<GapReviewSummary>({ right: 0, wrong: 0, promoted: 0 });
  const [done, setDone] = useState(false);
  const reportedDone = useRef(false);
  const ttsSupported = useTtsSupported();

  const card = cards[index];
  // Answering review cards: the pet stays put.
  useCompanionPage({ still: true });
  const finished = cards.length === 0 || done;
  // Without browser speech a listening card is asked like a meaning card.
  const listening = card?.mode === "listening" && ttsSupported;

  useEffect(() => {
    if (!onDone || !finished || reportedDone.current) return;
    reportedDone.current = true;
    onDone(summary);
  }, [onDone, finished, summary]);

  const speak = useCallback((rate = 1) => card?.spoken && speakFrench(card.spoken, rate), [card]);

  useEffect(() => {
    if (listening && !result) speak();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, listening]);

  const grade = useCallback(
    async (answer: string, hinted: boolean) => {
      if (!card || saving || result) return;
      setSaving(true);
      setSaveError(false);
      setPending({ answer, hinted });
      setGiven(answer);
      requestKey.current ??= newRequestKey();
      try {
        const r = await gradeGapReview({ gapIds: card.gapIds, variant: card.variant, answer, hinted, requestKey: requestKey.current });
        setResult(r);
        setSummary((s) => ({
          right: s.right + (r.correct ? 1 : 0),
          wrong: s.wrong + (r.correct ? 0 : 1),
          promoted: s.promoted + (r.status === "mastered" ? 1 : 0),
        }));
      } catch {
        setSaveError(true);
      } finally {
        setSaving(false);
      }
    },
    [card, saving, result],
  );

  const next = useCallback(() => {
    if (index + 1 >= cards.length) {
      setDone(true);
      return;
    }
    setIndex((i) => i + 1);
    setResult(null);
    setGiven("");
    setSaveError(false);
    setPending(null);
    requestKey.current = null;
  }, [index, cards.length]);

  async function markStatus(status: "mastered" | "dismissed") {
    if (!card) return;
    await Promise.all(card.gapIds.map((id) => setGapStatus(id, status))).catch(() => {});
    next();
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!result || e.key !== "Enter" || e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      next();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [result, next]);

  if (finished) {
    if (onDone) return null;
    return (
      <div className="rounded-xl bg-surface px-6 py-10 text-center shadow-card">
        <p className="text-lg">
          {cards.length === 0
            ? "Nothing to review today"
            : `${summary.right} right · ${summary.wrong} wrong · ${summary.promoted} mastered`}
        </p>
        {cards.length === 0 && <p className="mt-1 text-sm text-muted-foreground">Come back when words are due.</p>}
        <Link href="/vocabulary" className="mt-4 inline-block text-sm text-accent hover:underline">
          Back to vocabulary
        </Link>
      </div>
    );
  }

  const filled = card.sentence && result ? card.sentence.replace(BLANK, result.expected) : null;

  return (
    <div className="space-y-4" data-dict-source="none">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {index + 1} / {cards.length} · {card.typeLabel} · Box {card.box}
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

      <div className="rounded-xl bg-surface px-6 py-6 shadow-card">
        <FillInCard
          key={index}
          instruction={
            card.sentence
              ? listening
                ? "Listen and type the missing word."
                : "Type the missing French word."
              : listening
                ? "Listen and type the word."
                : "Type the French word for:"
          }
          sentence={card.sentence}
          en={listening ? null : card.en}
          hint={card.hint}
          audio={listening ? { onPlay: () => speak(), onSlow: () => speak(SLOW) } : undefined}
          answered={result !== null}
          disabled={saving}
          onSubmit={(answer, hinted) => grade(answer, hinted)}
          onDontKnow={() => grade("", false)}
        >
          {result && (
            <Reveal
              result={result}
              given={given}
              sentence={card.sentence}
              onSpeak={ttsSupported && (filled || result.lemma) ? () => speakFrench(filled ?? result.lemma) : undefined}
            />
          )}
        </FillInCard>

        {saveError && (
          <div className="mt-4 flex items-center justify-between rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
            <span>Could not save your answer.</span>
            <button
              type="button"
              onClick={() => pending && grade(pending.answer, pending.hinted)}
              className="font-medium underline"
            >
              Retry
            </button>
          </div>
        )}

        {result && (
          <Button onClick={next} className="mt-5 w-full">
            Next
          </Button>
        )}
      </div>
    </div>
  );
}

function Reveal({
  result,
  given,
  sentence,
  onSpeak,
}: {
  result: GapReviewResult;
  given: string;
  sentence: string | null;
  onSpeak?: () => void;
}) {
  return (
    <div className="space-y-4">
      {sentence && <ClozeSentence sentence={sentence} fill={result.expected} />}
      {result.en && sentence && <p className="text-[15px] text-muted-foreground">{result.en}</p>}

      <div
        className={
          result.correct
            ? "flex items-start gap-2 rounded-lg bg-success-soft px-3.5 py-2.5 text-sm text-success"
            : "flex items-start gap-2 rounded-lg bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
        }
      >
        {result.correct ? (
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <div>
          <p className="font-medium">
            {result.correct ? result.expected : `Answer: ${result.expected}`}
            {!result.correct && given.trim() && <span className="font-normal"> · You wrote: {given.trim()}</span>}
          </p>
          {result.correct && result.accentOnly && <p>Watch the accents: {result.expected}</p>}
          {result.correct && result.otherForm && <p>This sentence needs the form {result.expected}</p>}
        </div>
      </div>

      <div className="space-y-1.5 text-sm">
        <p className="flex items-center gap-2">
          <span className="font-semibold text-foreground">{result.lemma}</span>
          <span className="text-muted-foreground">{result.gloss}</span>
          {onSpeak && (
            <button
              type="button"
              onClick={onSpeak}
              aria-label="Play"
              className="rounded-full p-1 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </p>
        {result.wrongWord && (
          <p className="flex items-start gap-1.5 text-xs text-warning">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            The dictionary saved this under the wrong word. Dismiss it and add the right one from the sentence.
          </p>
        )}
        {result.metIn && <p className="text-xs text-muted-foreground">Met in {result.metIn}</p>}
        {result.original && (
          <p className="text-xs text-muted-foreground">
            Where you met it: <span lang="fr" className="italic">{result.original}</span>
          </p>
        )}
      </div>
    </div>
  );
}
