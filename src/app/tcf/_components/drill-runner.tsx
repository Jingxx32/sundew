"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, Eye, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccountId } from "@/components/account-session";
import { useFeatureLocked } from "@/components/access-context";
import { useCompanion, useCompanionPage } from "@/components/companion/companion-provider";
import { answerReaction } from "@/components/companion/state";
import { cn } from "@/lib/utils";
import { frenchSpacing } from "@/lib/text";
import { hasExplanationDetails } from "@/lib/tcf/reveal";
import { AnswerDetails, ExplanationToggle } from "./answer-details";
import { VerdictBar } from "./verdict-bar";
import { PracticeShell } from "./practice-shell";
import { QuestionBankSidebar } from "./question-bank-sidebar";
import { TranscriptPanel } from "./transcript-panel";
import { LevelBadge } from "./level-badge";
import { QuestionMedia } from "./question-media";
import { OptionList } from "./option-list";
import { QuestionNote } from "./question-note";
import type { AudioPlayerHandle } from "./audio-player";
import { useQuestionKeyboardNav } from "@/hooks/use-question-keyboard-nav";
import { nextStep } from "@/lib/tcf/drill-nav";
import { submitDrillAttempt } from "@/lib/tcf/pending-sync";
import { writeFromTcfPassage } from "@/lib/actions/tasks";
import { setTranscriptAlwaysShow, type TcfQuestionNote } from "@/lib/actions/settings";
import { userErrorMessage } from "@/lib/user-error";
import { transcriptPanel } from "@/lib/tcf/reveal";
import { formatLocations, SKILL_LABELS, STATUS_LABELS } from "@/lib/tcf/display";
import type { TcfQuestionForDrill, TcfQuestionLearning, TcfLevel } from "@/lib/actions/tcf";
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
        className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60"
      >
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Generating…
          </>
        ) : (
          <>
            <PenLine className="h-4 w-4" aria-hidden="true" />
            Write about this text
          </>
        )}
      </button>
      {error && <span className="text-sm text-danger">{error}</span>}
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
      <Button variant="outline" onClick={onPrev} disabled={atStart}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Previous
      </Button>
      <span className="text-sm tabular-nums text-muted-foreground">
        {done} / {total} done
      </span>
      <Button variant="outline" onClick={onNext} disabled={atEnd}>
        Next
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

interface DrillRunnerProps {
  questions: TcfQuestionForDrill[];
  learning: TcfQuestionLearning[];
  skill: "listening" | "reading";
  level: TcfLevel;
  /** How answers are recorded: the review centre passes "review". */
  mode?: "drill" | "review";
  initialIndex?: number;
  /** Levels with questions, for the sidebar's level tabs (round layout). */
  levels?: TcfLevel[];
  /** The learner's "Always show" transcript setting (round layout, listening). */
  transcriptAlwaysShow?: boolean;
  /** "single" is the review centre's one-question view: no sidebar navigation and no summary. */
  layout?: "round" | "single";
  /** Single layout: where "Next question" goes; null when the queue has nothing after this one. */
  nextHref?: string | null;
  /** Off inside the review centre, which already owns `?q=` at the page level for its single-question view. */
  syncUrl?: boolean;
  /** A guest on the TCF sample: the tutor shows as members only. */
  sampleOnly?: boolean;
  /** The user's notes on questions with a problem, by question id. */
  questionNotes?: Record<string, TcfQuestionNote>;
}

export function DrillRunner({
  questions: sessionInput,
  learning,
  skill,
  level,
  mode = "drill",
  initialIndex = 0,
  levels = [],
  transcriptAlwaysShow = false,
  layout = "round",
  nextHref = null,
  syncUrl = true,
  questionNotes,
}: DrillRunnerProps) {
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
  const [alwaysShow, setAlwaysShow] = useState(transcriptAlwaysShow);
  const audioRef = useRef<AudioPlayerHandle>(null);
  const { dispatch } = useCompanion();
  const celebrated = useRef(false);

  function changeAlwaysShow(on: boolean) {
    setAlwaysShow(on);
    setTranscriptAlwaysShow(on).catch(() => setAlwaysShow(!on));
  }

  const tcfLocked = useFeatureLocked("tcf");
  const aiLocked = useFeatureLocked("ai");
  const tcfAiLocked = tcfLocked || aiLocked;
  const q = questions.length > 0 ? questions[currentIndex] : undefined;
  // The pet's Ask tab is this question's tutor; before answering it gets no answer key.
  useCompanionPage({ ask: q ? { questionId: q.id, chosen: chosen ?? null, revealed: showAnswer, locked: tcfAiLocked } : null });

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
  // Done = answered before (saved status) or during this visit; the sidebar and
  // the Previous/Next bar both show this one number.
  const doneCount = questions.filter(
    (question) => completedIds.has(question.id) || (statusByQuestion[question.id] ?? "unseen") !== "unseen",
  ).length;

  function goTo(index: number) {
    if (index < 0 || index >= questions.length) return;
    const result = results[questions[index].id];
    setCurrentIndex(index);
    setExplanationOpen(false);
    setShowAnswer(Boolean(result || completedIds.has(questions[index].id)));
    setChosen(result?.chosen);
    setUncertain(result?.uncertain ?? false);
    window.scrollTo({ top: 0 });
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
    dispatch({ type: "react", reaction: answerReaction(correct, nextStreak) });
    submitDrillAttempt(owner, {
      questionId: q.id,
      chosen: optionIndex,
      uncertain,
      mode,
    });
  }

  useQuestionKeyboardNav({
    optionCount: q?.options.length ?? 0,
    onChoose: choose,
    onPrev: () => goTo(currentIndex - 1),
    onNext: () => goTo(currentIndex + 1),
    onPlayPause: skill === "listening" ? () => audioRef.current?.togglePlay() : undefined,
    onRewind: skill === "listening" ? () => audioRef.current?.rewind() : undefined,
    choiceLocked: showAnswer,
  });

  if (!q) {
    return (
      <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-muted-foreground">
        No questions to retry right now.
      </div>
    );
  }

  /** The duck celebrates the round once, not each time the summary is reopened. */
  function openSummary() {
    setShowSummary(true);
    window.scrollTo({ top: 0 });
    if (!celebrated.current) dispatch({ type: "react", reaction: "party" });
    celebrated.current = true;
  }

  /** The end-of-question action starts at the top of the next question, not mid-page under the old explanation. */
  function stepTo(index: number) {
    goTo(index);
    window.scrollTo({ top: 0 });
  }

  if (showSummary && !single) {
    const correct = answers.filter((answer) => answer.correct).length;
    const uncertainCorrect = answers.filter((answer) => answer.correct && answer.uncertain).length;
    const incorrect = answers.filter((answer) => !answer.correct).length;
    const needsReview = answers.filter((answer) => !answer.correct || answer.uncertain).length;
    return (
      <PracticeShell sidebar={sidebar()}>
      <section className="rounded-[24px] border border-border bg-surface px-8 py-10 text-center tabular-nums">
        <p className="text-sm font-semibold text-muted-foreground">{level} complete</p>
        <h2 className="mt-2 font-display text-[32px] font-extrabold tracking-[-0.025em]">{questions.length} questions done</h2>
        <p className="mt-5 text-base text-muted-foreground">
          {correct} correct · {uncertainCorrect} correct but uncertain · {incorrect} incorrect
        </p>
        <p className="mt-2 text-base text-danger">
          {needsReview} question{needsReview !== 1 ? "s" : ""} to retry
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href={`/tcf/review?skill=${skill}&level=${level}`}>Review now</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/${skill}`}>Back to {SKILL_LABELS[skill]}</Link>
          </Button>
        </div>
        <button
          type="button"
          onClick={() => setShowSummary(false)}
          className="mt-5 rounded text-[15px] text-muted-foreground hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Back to the questions
        </button>
      </section>
      </PracticeShell>
    );
  }

  const audioOnly = q.type === "image" || q.type === "spoken_options";
  const isReadingSplit = q.type === "reading_mcq" && Boolean(q.passage);
  const why = showAnswer && explanationOpen ? q.explanationMeta?.options : undefined;

  const status = statusByQuestion[q.id] ?? "unseen";
  // The rewritten `## Transcript` in an open explanation replaces the raw one (see `transcriptPanel`).
  const showTranscriptPanel =
    !single &&
    skill === "listening" &&
    (!q.transcript ||
      transcriptPanel({ transcript: q.transcript, explanation: q.explanation, explanationOpen: showAnswer && explanationOpen }) === "raw");

  const questionControls = (
    <div className="space-y-4">
      <p className="text-[19px] font-semibold leading-[1.45] text-foreground sm:text-[21px]">{frenchSpacing(q.questionText)}</p>

      {showTranscriptPanel && (
        <TranscriptPanel key={q.id} transcript={q.transcript} transcriptEn={q.transcriptEn} alwaysShow={alwaysShow} onAlwaysShowChange={changeAlwaysShow} />
      )}

      {!isReadingSplit && <QuestionMedia question={q} ref={audioRef} showTranslation />}

      {!showAnswer && (
        <label className="flex w-fit cursor-pointer items-center gap-2.5 py-1 text-base text-muted-foreground">
          <input
            type="checkbox"
            checked={uncertain}
            onChange={(event) => setUncertain(event.target.checked)}
            className="h-5 w-5 accent-primary"
          />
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

      {showAnswer && (
        <VerdictBar meta={q.explanationMeta} chosen={chosen} answer={q.answer} showKeyPoint />
      )}
      {showAnswer && hasExplanationDetails(q.explanationMeta, q.explanation) && (
        <ExplanationToggle open={explanationOpen} onToggle={() => setExplanationOpen((open) => !open)} />
      )}
      {showAnswer && chosen === undefined && (
        <p className="rounded-[14px] bg-surface-muted px-4 py-3 text-[15px] text-muted-foreground">
          Answer viewed: no attempt was recorded and the options are locked.
        </p>
      )}

      {!single && (
        <RoundNav
          className="mt-6 hidden lg:flex"
          onPrev={() => goTo(currentIndex - 1)}
          onNext={() => goTo(currentIndex + 1)}
          atStart={currentIndex === 0}
          atEnd={currentIndex === questions.length - 1}
          done={doneCount}
          total={questions.length}
        />
      )}

      {showAnswer && (
        <AnswerDetails question={q} explanationOpen={explanationOpen} showTranscript={single} />
      )}

      {showAnswer && endOfQuestion()}
    </div>
  );

  const body = (
    <div
      data-dict-source={`tcf:${q.id}`}
      data-dict-skill={skill}
      className={cn(!single && "pb-24 lg:pb-0", showAnswer && (single ? "pb-20" : "pb-36 lg:pb-20"))}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {!single && (
            <span className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
              {currentIndex + 1}
            </span>
          )}
          <LevelBadge level={q.level} className="px-2 py-0.5 text-[13px]" />
          <span className="text-[15px] text-muted-foreground">
            Test {q.testLabel} · Q{q.orderIndex}
            {!single && ` · ${STATUS_LABELS[status].toLowerCase()}`}
          </span>
          {q.alsoIn && q.alsoIn.length > 0 && (
            <span className="text-[15px] text-muted-foreground">
              Also in {formatLocations(q.alsoIn)}
            </span>
          )}
        </div>
        {!showAnswer && (
          <Button variant="outline" size="sm" className="h-9 px-4 text-sm" onClick={revealAnswer}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            Show answer
          </Button>
        )}
      </div>

      <QuestionNote note={questionNotes?.[q.id]} answer={q.answer} />

      {isReadingSplit ? (
        <div className="mt-5 space-y-5 xl:grid xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] xl:items-start xl:gap-8 xl:space-y-0">
          <div className="space-y-3 xl:sticky xl:top-[calc(var(--site-header-height)+1.5rem)] xl:max-h-[calc(100dvh-var(--site-header-height)-3rem)] xl:overflow-y-auto xl:overscroll-contain">
            <QuestionMedia question={q} ref={audioRef} showTranslation />
            {!tcfAiLocked && <WritePassageButton questionId={q.id} />}
          </div>
          {questionControls}
        </div>
      ) : (
        <div className="mt-5">{questionControls}</div>
      )}

      {!single && (
        <RoundNav
          className="fixed inset-x-0 bottom-0 z-20 border-t border-border/60 bg-background/95 px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur lg:hidden"
          onPrev={() => goTo(currentIndex - 1)}
          onNext={() => goTo(currentIndex + 1)}
          atStart={currentIndex === 0}
          atEnd={currentIndex === questions.length - 1}
          done={doneCount}
          total={questions.length}
        />
      )}
    </div>
  );

  return single ? body : <PracticeShell wide={isReadingSplit} sidebar={sidebar()}>{body}</PracticeShell>;

  function sidebar() {
    return (
      <QuestionBankSidebar
        skill={skill}
        level={level}
        levels={levels}
        questions={questions}
        currentIndex={currentIndex}
        onSelect={goTo}
        statusByQuestion={statusByQuestion}
        completedIds={completedIds}
        done={doneCount}
      />
    );
  }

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
          <Button onClick={openSummary}>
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
