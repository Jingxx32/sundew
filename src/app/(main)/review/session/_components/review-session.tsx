"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NotebookReviewCard } from "@/lib/actions/tcf-notebook";
import type { GapReviewCard } from "@/lib/actions/vocab-gaps";
import type { TcfGeneratedReviewItem } from "@/lib/db/schema";
import { SKILL_LABELS } from "@/lib/tcf/display";
import type { NotebookSkill } from "@/lib/tcf/notebook/skill";
import { GapReviewRunner } from "../../../vocabulary/review/_components/gap-review-runner";
import { NotebookReviewRunner } from "./notebook-review-runner";

type Phase = "words" | "notes" | "done";
type Items = Record<string, TcfGeneratedReviewItem | null>;

/** The route's items for these ids (validated on the server); a bad body or entry becomes null. */
function itemsFor(ids: string[], body: unknown): Items {
  const record = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  return Object.fromEntries(
    ids.map((id) => {
      const v = record[id] as Record<string, unknown> | null | undefined;
      const ok =
        typeof v === "object" && v !== null &&
        (v.format === "cloze"
          ? typeof v.sentence === "string" && typeof v.en === "string" && typeof v.instruction === "string" && Array.isArray(v.answers)
          : typeof v.stem === "string" && Array.isArray(v.options) && typeof v.answer === "number");
      return [id, ok ? (v as TcfGeneratedReviewItem) : null];
    }),
  );
}

/**
 * Due words first, then due notebook cards; with `skill`, that skill's notebook cards only
 * (`words` is then empty). `notes` is always empty without TCF access. Without
 * `generateItems` (anyone but a member) no AI questions are requested: every card is
 * self-graded.
 */
export function ReviewSession({
  words,
  notes,
  skill,
  generateItems,
  backHref,
}: {
  words: GapReviewCard[];
  notes: NotebookReviewCard[];
  skill?: NotebookSkill;
  generateItems: boolean;
  backHref: string;
}) {
  // Each grade revalidates this page and re-sends both lists; keep the ones the session started with.
  const [deck] = useState(() => ({ words, notes }));
  const [phase, setPhase] = useState<Phase>("words");
  const [items, setItems] = useState<Items | "pending">(() =>
    generateItems ? "pending" : itemsFor(deck.notes.map((note) => note.noteId), null),
  );
  const hasNotes = deck.notes.length > 0;

  // Generate the notebook questions while the learner works through the words. A route, not a
  // server action: Next runs actions one at a time, and word grades must not wait for the AI.
  useEffect(() => {
    if (!hasNotes || !generateItems) return;
    const ids = deck.notes.map((note) => note.noteId);
    const controller = new AbortController();
    // Started on the next tick, so Strict Mode's mount-unmount-mount sends one request, not two.
    const timer = setTimeout(() => {
      fetch("/api/tcf/notebook-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteIds: ids }),
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (body) => setItems(itemsFor(ids, body)),
          // Any failure (budget, network, bad JSON): every card falls back to self-grading.
          () => {
            if (!controller.signal.aborted) setItems(itemsFor(ids, null));
          },
        );
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [hasNotes, generateItems, deck]);

  const wordsDone = useCallback(() => setPhase(hasNotes ? "notes" : "done"), [hasNotes]);
  const notesDone = useCallback(() => setPhase("done"), []);

  return (
    <div>
      <h1 className="mb-1 text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">
        {skill ? `${SKILL_LABELS[skill]} notebook` : hasNotes ? "Review notebook and words" : "Review due vocabulary"}
      </h1>
      <p className="mb-6 text-sm text-muted-foreground sm:text-base">
        {skill
          ? "Questions from the notebook entries that are due now."
          : hasNotes
            ? "Due words first, then questions from your notebook."
            : "The words that are due now."}
      </p>

      {phase === "words" && <GapReviewRunner initialCards={deck.words} onDone={wordsDone} />}
      {phase === "notes" && <NotebookReviewRunner cards={deck.notes} items={items} onDone={notesDone} />}
      {phase === "done" && (
        <div className="rounded-[24px] border border-border bg-surface px-6 py-10 text-center shadow-card">
          <CheckCircle2 className="mx-auto h-6 w-6 text-success" aria-hidden="true" />
          <p className="mt-3 text-lg">Done for now</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {deck.words.length + deck.notes.length > 0 ? "You finished this review session." : "Nothing is due right now."}
          </p>
          <Button asChild className="mt-5">
            <Link href={backHref}>
              {skill ? "Back to Review" : "Back to Today"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
