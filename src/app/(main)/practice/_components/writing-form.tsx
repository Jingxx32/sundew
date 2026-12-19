"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MembersOnlyNote } from "@/components/members-only-note";
import { useFeatureLocked } from "@/components/access-context";
import { createSubmission } from "@/lib/actions/tasks";
import { countWords } from "@/lib/cefr";
import { userErrorMessage } from "@/lib/user-error";

type Props = {
  taskId: string;
  minWordCount: number;
  maxWordCount: number;
  /** Sends the text; defaults to a free-writing submission. Redirects on success. */
  onSubmit?: (text: string) => Promise<void>;
};

const draftStorageKey = (taskId: string) => `sundew.writing.draft:${taskId}`;

export function WritingForm({ taskId, minWordCount, maxWordCount, onSubmit }: Props) {
  const [text, setText] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);
  // Guests save their writing; feedback is an AI feature.
  const aiLocked = useFeatureLocked("ai");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(draftStorageKey(taskId));
    } catch {}
    const frame = window.requestAnimationFrame(() => {
      if (saved) setText(saved);
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [taskId]);

  useEffect(() => {
    if (!hydrated || submittedRef.current) return;
    try {
      const key = draftStorageKey(taskId);
      if (text) window.localStorage.setItem(key, text);
      else window.localStorage.removeItem(key);
    } catch {}
  }, [hydrated, taskId, text]);

  useEffect(
    () => () => {
      if (submittedRef.current) {
        try {
          window.localStorage.removeItem(draftStorageKey(taskId));
        } catch {}
      }
    },
    [taskId],
  );

  const words = text.trim() ? countWords(text) : 0;
  const belowMin = words > 0 && words < minWordCount;
  const aboveMax = maxWordCount > 0 && words > maxWordCount;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || isPending) return;
    setError(null);
    submittedRef.current = true;
    startTransition(async () => {
      try {
        await (onSubmit ? onSubmit(text.trim()) : createSubmission(taskId, text.trim()));
        try {
          window.localStorage.removeItem(draftStorageKey(taskId));
        } catch {}
      } catch (err) {
        unstable_rethrow(err); // the redirect to the feedback page
        submittedRef.current = false;
        // The text stays in the box, so nothing written is lost.
        setError(userErrorMessage(err, "Couldn't submit your writing. Try again."));
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <textarea
        lang="fr"
        aria-label="Your response in French"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Écrivez votre réponse en français…"
        disabled={isPending}
        rows={12}
        className="w-full resize-none rounded-xl border border-border bg-surface px-5 py-4 text-base leading-relaxed text-foreground transition-colors placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Word count indicator */}
        <p className="text-xs tabular-nums">
          {words === 0 ? (
            <span className="text-muted-foreground">
              Target: {minWordCount}–{maxWordCount} words
            </span>
          ) : belowMin ? (
            <span className="font-medium text-warning">
              {words} word{words !== 1 ? "s" : ""} — aim for {minWordCount}+
            </span>
          ) : aboveMax ? (
            <span className="font-medium text-warning">
              {words} words — aim for {maxWordCount} max
            </span>
          ) : (
            <span className="font-medium text-success">
              {words} word{words !== 1 ? "s" : ""}
            </span>
          )}
        </p>

        {aiLocked && <MembersOnlyNote feature="ai" className="mr-auto" />}
        <Button type="submit" disabled={isPending || !text.trim()}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {aiLocked ? "Saving…" : "Submitting…"}
            </>
          ) : aiLocked ? (
            "Save my writing"
          ) : (
            "Submit for Feedback"
          )}
        </Button>
      </div>

      {error && <p role="alert" className="text-xs text-danger">{error}</p>}

      {belowMin && (
        <p className="text-xs text-warning">
          {aiLocked
            ? "You're below the minimum — you can still save it."
            : "You're below the minimum — you can still submit, but a longer response gives richer feedback."}
        </p>
      )}
      {aboveMax && (
        <p className="text-xs text-warning">
          You&apos;re over the {maxWordCount}-word limit — TCF examiners penalize exceeding the target range.
        </p>
      )}
    </form>
  );
}
