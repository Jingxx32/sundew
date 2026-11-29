"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, Eye, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccountId } from "@/components/account-session";
import { cn } from "@/lib/utils";
import { hasExplanationDetails } from "@/lib/tcf/reveal";
import { AnswerDetails, ExplanationToggle } from "./answer-details";
import { TutorDock } from "./tutor-dock";
import { VerdictBar } from "./verdict-bar";
import { LevelNav } from "./level-nav";
import { LevelBadge } from "./level-badge";
import { QuestionMedia } from "./question-media";
import { OptionList } from "./option-list";
import { MarkGapFloater } from "./mark-gap-floater";
import type { AudioPlayerHandle } from "./audio-player";
import { useQuestionKeyboardNav } from "@/hooks/use-question-keyboard-nav";
import { nextStep } from "@/lib/tcf/drill-nav";
import { submitDrillAttempt } from "@/lib/tcf/pending-sync";
import { writeFromTcfPassage } from "@/lib/actions/tasks";
import { userErrorMessage } from "@/lib/user-error";
import { SKILL_LABELS } from "@/lib/tcf/display";
import type { TcfDrillSessionKind, TcfQuestionForDrill, TcfQuestionLearning, TcfLevel } from "@/lib/actions/tcf";
import type { TcfLearningStatus } from "@/lib/tcf/learning";

type RoundResult = { chosen: number; correct: boolean; uncertain: boolean };

function WritePassageButton({ questionId }: { questionId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function handleClick() {
    setError(null);
    startTransition(async () => {
      try {
        router.push(`/practice?taskId=${await writeFromTcfPassage(questionId)}`);
      } catch (err) {
        setError(userErrorMessage(err, "Failed. Try again."));
      }
    });
  }
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-accent disabled:opacity-60"
      >
        {pending ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Generating…
          </>
        ) : (
          <>
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            Write about this text
          </>
        )}
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}

function RoundNav({
  className,
  onPrev,
  onNext,
  atStart,
  atEnd,
  done,
  total,
}: {
  className?: string;
  onPrev: () => void;
  onNext: () => void;
  atStart: boolean;
  atEnd: boolean;
  done: number;
  total: number;
}) {
  return (
    <div className={cn("flex items-center justify-between", className)}>
      <Button variant="outline" size="sm" onClick={onPrev} disabled={atStart}>
        <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
        Previous
      </Button>
      <span className="font-mono text-xs text-muted-foreground">
        {done} / {total} done
      </span>
      <Button variant="outline" size="sm" onClick={onNext} disabled={atEnd}>
        Next
        <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

interface DrillRunnerProps {
  questions: TcfQuestionForDrill[];
  learning: TcfQuestionLearning[];
  skill: "listening" | "reading";
  level: TcfLevel;
  kind: TcfDrillSessionKind;
  initialIndex?: number;
  /** "single" is the review centre's one-question view: no round navigation and no summary. */
  layout?: "round" | "single";
  /** Single layout: where "Next question" goes; null when the queue has nothing after this one. */
  nextHref?: string | null;
  /** Off inside the review centre, which already owns `?q=` at the page level for its single-question view. */
  syncUrl?: boolean;
  /** A guest on the TCF sample: the tutor shows as members only. */
  sampleOnly?: boolean;
}

export function DrillRunner({
  questions: sessionInput,
  learning,
  skill,
  level,
  kind,
  initialIndex = 0,
  layout = "round",
  nextHref = null,
  syncUrl = true,
  sampleOnly = false,
}: DrillRunnerProps) {
  const router = useRouter();
  const owner = useAccountId();
  // A round is a fixed set of questions, but answering one revalidates the TCF
  // paths, which re-runs the scheduler on the server: `getTcfScheduledDrillQuestions`
  // ranks by learning status, so the just-answered question can be reordered or
  // sliced out of a "10"/"20" round entirely. `currentIndex` is a position, so
  // that would swap the question under the learner's finger the instant they
  // answer. Snapshot on mount instead; the page keys this component by
  // skill/level/round, so picking another session still gives a fresh list.
  const [questions] = useState(sessionInput);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  // The summary is opened by the learner, never forced: answering the last question
  // must still show that question's explanation.
  const [showSummary, setShowSummary] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [explanationOpen, setExplanationOpen] = useState(false);
  const [chosen, setChosen] = useState<number>();
  const [uncertain, setUncertain] = useState(false);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Record<string, RoundResult>>({});
  const [statusByQuestion, setStatusByQuestion] = useState<Record<string, TcfLearningStatus>>(() =>
    Object.fromEntries(learning.map((item) => [item.questionId, item.status])),
  );
  const [streakByQuestion, setStreakByQuestion] = useState<Record<string, number>>(() =>
    Object.fromEntries(learning.map((item) => [item.questionId, item.consecutiveConfidentCorrect])),
  );
  const audioRef = useRef<AudioPlayerHandle>(null);

  const q = questions.length > 0 ? questions[currentIndex] : undefined;

  // Keep `?q=` pointed at the question on screen so the URL is shareable and
  // a reload lands back where you were — via the History API directly (not
  // next/navigation's router) so stepping through questions never triggers a
  // server round-trip.
  useEffect(() => {
    if (!syncUrl || !q) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("q") === q.id) return;
    url.searchParams.set("q", q.id);
    window.history.replaceState(null, "", url);
  }, [syncUrl, q]);
  const answers = Object.values(results);
  const single = layout === "single";

  function goTo(index: number) {
    if (index < 0 || index >= questions.length) return;
    const result = results[questions[index].id];
    setCurrentIndex(index);
    setExplanationOpen(false);
    setShowAnswer(Boolean(result || completedIds.has(questions[index].id)));
    setChosen(result?.chosen);
    setUncertain(result?.uncertain ?? false);
  }
  function completeCurrent(id: string) {
    setCompletedIds((previous) => new Set(previous).add(id));
  }
  function revealAnswer() {
    if (!q || showAnswer) return;
    setShowAnswer(true);
    completeCurrent(q.id);
  }
  function choose(optionIndex: number) {
    if (!q || showAnswer) return;
    const correct = optionIndex === q.answer;
    setChosen(optionIndex);
    setShowAnswer(true);
    completeCurrent(q.id);
    setResults((previous) => ({ ...previous, [q.id]: { chosen: optionIndex, correct, uncertain } }));
    const nextStreak = correct && !uncertain ? (streakByQuestion[q.id] ?? 0) + 1 : 0;
    setStreakByQuestion((previous) => ({ ...previous, [q.id]: nextStreak }));
    setStatusByQuestion((previous) => ({
      ...previous,
      [q.id]: !correct || uncertain ? "needs_review" : nextStreak >= 3 ? "stable" : "in_progress",
    }));
    submitDrillAttempt(owner, {
      questionId: q.id,
      chosen: optionIndex,
      uncertain,
      mode: kind === "review" ? "review" : "drill",
    });
  }

  useQuestionKeyboardNav({
    optionCount: q?.options.length ?? 0,
    onChoose: choose,
    onPrev: () => goTo(currentIndex - 1),
    onNext: () => goTo(currentIndex + 1),
    onPlayPause: () => audioRef.current?.togglePlay(),
    onRewind: () => audioRef.current?.rewind(),
    choiceLocked: showAnswer,
  });

  if (!q) {
    return (
      <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-muted-foreground">
        No questions to retry right now.
      </div>
    );
  }

  /** The end-of-question action starts at the top of the next question, not mid-page under the old explanation. */
  function stepTo(index: number) {
    goTo(index);
    window.scrollTo({ top: 0 });
  }
  function startAnotherRound() {
    router.push(`/tcf/drill?skill=${skill}&level=${level}&round=10&run=${Date.now()}`);
  }

  if (showSummary && !single) {
    const correct = answers.filter((answer) => answer.correct).length;
    const uncertainCorrect = answers.filter((answer) => answer.correct && answer.uncertain).length;
    const incorrect = answers.filter((answer) => !answer.correct).length;
    const needsReview = answers.filter((answer) => !answer.correct || answer.uncertain).length;
    return (
      <section className="mx-auto max-w-xl rounded-2xl bg-surface shadow-card px-8 py-10 text-center">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Session complete</p>
        <h2 className="mt-2 font-display text-[30px] font-bold tracking-[-0.025em]">{questions.length} questions done</h2>
        <p className="mt-5 text-sm text-muted-foreground">
          {correct} correct · {uncertainCorrect} correct but uncertain · {incorrect} incorrect
        </p>
        <p className="mt-2 text-sm text-danger">
          {needsReview} question{needsReview !== 1 ? "s" : ""} to retry
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button onClick={startAnotherRound}>
            10 more questions
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button asChild variant="outline">
            <Link href={`/tcf/review?skill=${skill}&level=${level}`}>Review now</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/${skill}`}>Back to {SKILL_LABELS[skill]}</Link>
          </Button>
        </div>
        <button type="button" onClick={() => setShowSummary(false)} className="mt-5 text-sm text-muted-foreground hover:text-accent">
          Back to the questions
        </button>
      </section>
    );
  }

  const audioOnly = q.type === "image" || q.type === "spoken_options";
  const why = showAnswer && explanationOpen ? q.explanationMeta?.options : undefined;

  return (
    <div className="flex flex-col gap-4 min-h-0 md:flex-row md:gap-6">
      {!single && (
        <LevelNav
          questions={questions}
          currentIndex={currentIndex}
          onSelect={goTo}
          statusByQuestion={statusByQuestion}
          completedIds={completedIds}
        />
      )}

      <div className={cn("flex-1 min-w-0", !single && "pb-16 md:pb-0", showAnswer && (single ? "pb-20" : "pb-32 md:pb-20"))}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-4">
          <div className={cn("flex-wrap items-center gap-2", single ? "flex" : "hidden md:flex")}>
            {!single && (
              <span className="text-lg font-semibold">
                Question {currentIndex + 1} of {questions.length}
              </span>
            )}
            <span className="font-mono text-xs text-muted-foreground">
              Test {q.testNumber} · Q{q.orderIndex}
            </span>
            <LevelBadge level={q.level} />
          </div>
          {!showAnswer && (
            <button
              type="button"
              onClick={revealAnswer}
              className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Show answer
            </button>
          )}
        </div>

        <div className="space-y-3 rounded-xl bg-surface shadow-card px-4 py-4 md:space-y-4 md:px-6 md:py-5">
          <p className="text-lg leading-snug text-foreground">{q.questionText}</p>

          <MarkGapFloater skill={skill} questionId={q.id}>
            <QuestionMedia question={q} ref={audioRef} />
          </MarkGapFloater>

          {!showAnswer && (
            <label className="flex items-center gap-2 rounded-lg bg-warning-soft/50 px-3 py-2 text-sm">
              <input type="checkbox" checked={uncertain} onChange={(event) => setUncertain(event.target.checked)} />
              I’m not sure / I’m guessing
            </label>
          )}

          <OptionList
            options={q.options}
            chosen={chosen}
            answer={q.answer}
            revealed={showAnswer}
            audioOnly={audioOnly}
            onChoose={choose}
            why={why}
          />

          {/* Writing from a passage is a members-only AI action; guests never see it. */}
          {!sampleOnly && q.type === "reading_mcq" && q.passage && <WritePassageButton questionId={q.id} />}

          {showAnswer && (
            <VerdictBar meta={q.explanationMeta} chosen={chosen} answer={q.answer} showKeyPoint={explanationOpen} />
          )}
          {showAnswer && hasExplanationDetails(q.explanationMeta, q.explanation) && (
            <ExplanationToggle open={explanationOpen} onToggle={() => setExplanationOpen((open) => !open)} />
          )}
          {showAnswer && chosen === undefined && (
            <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-muted-foreground">
              Answer viewed: no attempt was recorded and the options are locked.
            </p>
          )}
        </div>

        {!single && <RoundNav
          className="mt-4 hidden md:flex"
          onPrev={() => goTo(currentIndex - 1)}
          onNext={() => goTo(currentIndex + 1)}
          atStart={currentIndex === 0}
          atEnd={currentIndex === questions.length - 1}
          done={completedIds.size}
          total={questions.length}
        />}

        <p className="mt-2 hidden text-center font-mono text-[10px] text-muted-foreground md:block">
          A–D to answer · ← → to move{q.type !== "reading_mcq" ? " · Space to play · R to rewind" : ""}
        </p>

        {showAnswer && <AnswerDetails question={q} skill={skill} explanationOpen={explanationOpen} markGaps />}

        {showAnswer && endOfQuestion()}

        <TutorDock key={q.id} questionId={q.id} chosen={chosen ?? null} revealed={showAnswer} aboveNav={!single} locked={sampleOnly} />

        {!single && <RoundNav
          className="fixed inset-x-0 bottom-0 z-20 border-t border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur md:hidden"
          onPrev={() => goTo(currentIndex - 1)}
          onNext={() => goTo(currentIndex + 1)}
          atStart={currentIndex === 0}
          atEnd={currentIndex === questions.length - 1}
          done={completedIds.size}
          total={questions.length}
        />}
      </div>
    </div>
  );

  /** Below the explanation, where the learner finishes reading: the one obvious way on. */
  function endOfQuestion() {
    if (single) {
      return (
        <div className="mt-6 flex justify-end">
          {nextHref ? (
            <Button asChild>
              <Link href={nextHref}>
                Next question
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing left to retry with these filters.</p>
          )}
        </div>
      );
    }
    const step = nextStep(questions.map((question) => question.id), completedIds, currentIndex);
    return (
      <div className="mt-6 flex justify-end">
        {step.kind === "summary" ? (
          <Button onClick={() => { setShowSummary(true); window.scrollTo({ top: 0 }); }}>
            See summary
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button onClick={() => stepTo(step.index)}>
            {step.kind === "next" ? "Next question" : "Unanswered question"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    );
  }
}
