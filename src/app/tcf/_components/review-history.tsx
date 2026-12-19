"use client";

import { useState, useTransition } from "react";
import { Trash2, RotateCcw } from "lucide-react";
import { deleteTcfQuestionAttempt, resetTcfQuestionLearningHistory, type TcfQuestionAttemptHistory } from "@/lib/actions/tcf";

function outcome(attempt: TcfQuestionAttemptHistory) {
  if (!attempt.correct) return "Incorrect";
  return attempt.uncertain ? "Correct, but uncertain" : "Correct";
}

export function ReviewHistory({ questionId, initialHistory }: { questionId: string; initialHistory: TcfQuestionAttemptHistory[] }) {
  const [history, setHistory] = useState(initialHistory);
  const [resetArmed, setResetArmed] = useState(false);
  const [deleteArmedId, setDeleteArmedId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function remove(attempt: TcfQuestionAttemptHistory) {
    if (deleteArmedId !== attempt.id) {
      setDeleteArmedId(attempt.id);
      return;
    }
    startTransition(async () => {
      await deleteTcfQuestionAttempt(attempt.id);
      setHistory((items) => items.filter((item) => item.id !== attempt.id));
      setDeleteArmedId(null);
    });
  }
  function reset() {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    startTransition(async () => {
      await resetTcfQuestionLearningHistory(questionId);
      setHistory([]);
      setResetArmed(false);
    });
  }
  return (
    <aside className="mt-6 rounded-xl border border-border/70 bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">History</h2>
          <p className="text-xs text-muted-foreground">Deleting a row recalculates this question’s state immediately.</p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={reset}
          className="flex items-center gap-1.5 rounded-lg border border-danger/40 px-3 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40 disabled:opacity-60"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {resetArmed ? "Confirm reset" : "Reset this question"}
        </button>
      </div>
      {resetArmed && (
        <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
          This second confirmation deletes every attempt on this question.
        </p>
      )}
      <div className="mt-4 space-y-2">
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No attempts recorded.</p>
        ) : (
          history.map((attempt) => {
            const armed = deleteArmedId === attempt.id;
            return (
              <div key={attempt.id} className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted px-3 py-2 text-xs">
                <span className="tabular-nums">
                  {new Intl.DateTimeFormat("en-CA", { dateStyle: "medium" }).format(attempt.answeredAt)} · {attempt.mode} ·{" "}
                  {String.fromCharCode(65 + attempt.chosen)} · <strong>{outcome(attempt)}</strong>
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => remove(attempt)}
                  aria-label={armed ? "Confirm delete attempt" : "Delete this attempt"}
                  className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md px-2 font-medium text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {armed && <span>Confirm</span>}
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
