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
import { AnswerBox } from "./answer-box";

type Props = {
  taskId: string;
  minWordCount: number;
  maxWordCount: number;
  /** Sends the text; defaults to a free-writing submission. Redirects on success. */
  onSubmit?: (text: string) => Promise<void>;
  /** The form sits beside the task on wide screens. */
  tall?: boolean;
};

const draftStorageKey = (taskId: string) => `sundew.writing.draft:${taskId}`;

export function WritingForm({ taskId, minWordCount, maxWordCount, onSubmit, tall }: Props) {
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

  const words = countWords(text);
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
      <AnswerBox
        label="Your response in French"
        value={text}
        onChange={setText}
        minWords={minWordCount}
        maxWords={maxWordCount}
        saved={hydrated && text.length > 0}
        disabled={isPending}
        tall={tall}
      />

      <div className="flex flex-wrap items-center justify-end gap-4">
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
            "Submit for feedback"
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
