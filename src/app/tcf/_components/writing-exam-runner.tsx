"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAccountId } from "@/components/account-session";
import { useCompanionPage } from "@/components/companion/companion-provider";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { countWords } from "@/lib/cefr";
import { handInWritingExam, type WritingTaskText } from "@/lib/actions/tcf-writing";
import { TACHE_RULES, WRITING_EXAM_SECONDS } from "@/lib/tcf-writing/constants";
import { decodeDrafts, draftKey, encodeDrafts } from "@/lib/tcf-writing/drafts";
import { userErrorMessage } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { PracticeShell } from "./practice-shell";
import { WritingExamSidebar } from "./writing-exam-sidebar";
import { WritingPrompt } from "./writing-prompt";

/**
 * A timed TCF writing exam: three tasks, one hour. Drafts and time left live in this
 * browser until hand-in; at 0:00 the exam is handed in as it stands.
 */
export function WritingExamRunner({
  attemptId,
  set,
  tasks,
}: {
  attemptId: string;
  set: { month: string; number: number };
  tasks: [WritingTaskText, WritingTaskText, WritingTaskText];
}) {
  const owner = useAccountId();
  const key = draftKey(owner, attemptId);
  const [texts, setTexts] = useState<[string, string, string]>(["", "", ""]);
  const [currentIndex, setCurrentIndex] = useState(0);
  // The timer only runs once saved drafts have been read, so a reload never resets the time.
  const [ready, setReady] = useState(false);
  const [remaining, setRemaining] = useState(WRITING_EXAM_SECONDS);
  const remainingRef = useRef(WRITING_EXAM_SECONDS);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finishing, startFinish] = useTransition();
  const handedIn = useRef(false);

  // A running exam has no dictionary or tutor: the pet sleeps.
  useCompanionPage({ sleeping: true });

  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {}
    const saved = decodeDrafts(raw);
    const frame = window.requestAnimationFrame(() => {
      if (saved) {
        setTexts(saved.texts);
        remainingRef.current = saved.remaining;
        setRemaining(saved.remaining);
      }
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [key]);

  useEffect(() => {
    if (!ready || handedIn.current) return;
    try {
      window.localStorage.setItem(key, encodeDrafts({ texts, remaining }));
    } catch {}
  }, [ready, key, texts, remaining]);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const words = texts.map(countWords);
  const empty = texts.filter((text) => !text.trim()).length;

  /** `timeUp` skips the empty-tasks confirm. */
  function finish(timeUp = false) {
    if (handedIn.current) return;
    if (!timeUp && !confirmFinish && empty > 0) {
      setConfirmFinish(true);
      return;
    }
    handedIn.current = true;
    setError(null);
    const final = texts;
    startFinish(async () => {
      try {
        await handInWritingExam(attemptId, final);
      } catch (err) {
        unstable_rethrow(err); // the redirect to the result page
        handedIn.current = false;
        setError(userErrorMessage(err, "Couldn't hand in your exam. Your drafts are saved; try again."));
        return;
      }
    });
  }

  // Drafts go once the hand-in has redirected away (the redirect is thrown, so clear on unmount).
  useEffect(
    () => () => {
      if (handedIn.current) {
        try {
          window.localStorage.removeItem(key);
        } catch {}
      }
    },
    [key],
  );

  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  const running = ready && !paused && visible && !finishing;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      // At 0:00 the exam was handed in once; a failed hand-in waits for the Finish button.
      if (remainingRef.current === 0) return;
      const next = Math.max(0, remainingRef.current - 1);
      remainingRef.current = next;
      setRemaining(next);
      if (next === 0) finishRef.current(true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  // Drafts saved at 0:00 (the tab closed mid hand-in, or it failed): hand in once on return.
  useEffect(() => {
    if (ready && remainingRef.current === 0) finishRef.current(true);
  }, [ready]);

  function goTo(index: number) {
    if (index < 0 || index > 2) return;
    setCurrentIndex(index);
    setConfirmFinish(false);
    window.scrollTo({ top: 0 });
  }

  const task = tasks[currentIndex];
  const rules = TACHE_RULES[task.tache];

  return (
    <PracticeShell
      wide={task.tache === 3}
      sidebar={
        <WritingExamSidebar
          set={set}
          taches={tasks.map((t) => t.tache)}
          words={words}
          currentIndex={currentIndex}
          onSelect={goTo}
          remaining={remaining}
          paused={paused}
          onTogglePause={() => setPaused((p) => !p)}
          confirmFinish={confirmFinish}
          empty={empty}
          finishing={finishing}
          onFinish={() => finish()}
        />
      }
    >
      <div className="space-y-6">
        {error && <p className="rounded-[14px] bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
            {currentIndex + 1}
          </span>
          <Chip variant="accent" className="px-2.5 py-0.5 text-[13px] font-semibold">
            Tâche {task.tache}
          </Chip>
          <span className="text-[15px] text-muted-foreground">
            Task {currentIndex + 1} of 3 · {rules.minWords}–{rules.maxWords} words
          </span>
        </div>

        <WritingPrompt task={task} showTranslation={false} />

        <div>
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-accent">Your response</div>
          <textarea
            lang="fr"
            value={texts[currentIndex]}
            onChange={(e) => {
              const value = e.target.value;
              setTexts((prev) => prev.map((text, i) => (i === currentIndex ? value : text)) as [string, string, string]);
            }}
            placeholder="Écrivez votre réponse en français…"
            disabled={finishing}
            rows={12}
            aria-label={`Your response to Tâche ${task.tache}`}
            className="w-full resize-none rounded-xl border border-border bg-surface px-5 py-4 text-base leading-relaxed text-foreground transition-colors placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
          />
          <div className="mt-2 flex items-center justify-between text-xs tabular-nums text-muted-foreground">
            <span
              className={cn(
                words[currentIndex] >= rules.minWords && words[currentIndex] <= rules.maxWords
                  ? "font-medium text-success"
                  : words[currentIndex] > rules.maxWords
                    ? "font-medium text-warning"
                    : words[currentIndex] > 0
                      ? "font-medium text-warning"
                      : undefined,
              )}
            >
              {words[currentIndex]} word{words[currentIndex] === 1 ? "" : "s"} · aim for {rules.minWords}–{rules.maxWords}
              {words[currentIndex] > rules.maxWords ? " (over max)" : ""}
            </span>
            <span>{ready ? "Saved" : ""}</span>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-5">
          <Button variant="outline" onClick={() => goTo(currentIndex - 1)} disabled={currentIndex === 0}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">{currentIndex + 1} / 3</span>
          <Button variant="outline" onClick={() => goTo(currentIndex + 1)} disabled={currentIndex === 2}>
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </PracticeShell>
  );
}
