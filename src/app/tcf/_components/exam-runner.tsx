"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { frenchSpacing } from "@/lib/text";
import { Button } from "@/components/ui/button";
import { useAccountId } from "@/components/account-session";
import { useFeatureLocked } from "@/components/access-context";
import { useCompanionPage } from "@/components/companion/companion-provider";
import { hasExplanationDetails } from "@/lib/tcf/reveal";
import { AnswerDetails, ExplanationToggle } from "./answer-details";
import { VerdictBar } from "./verdict-bar";
import { LevelBadge } from "./level-badge";
import { QuestionMedia } from "./question-media";
import { OptionList } from "./option-list";
import { QuestionNote } from "./question-note";
import { PracticeShell } from "./practice-shell";
import { ExamSidebar, formatClock } from "./exam-sidebar";
import type { AudioPlayerHandle } from "./audio-player";
import { useQuestionKeyboardNav } from "@/hooks/use-question-keyboard-nav";
import { LEVEL_ORDER, levelBadgeStyle } from "@/lib/tcf/display";
import { submitExamAttempt } from "@/lib/tcf/pending-sync";
import {
  EXAM_DURATION_SECONDS,
  decodeExamProgress,
  decodeExamRemaining,
  encodeExamProgress,
  examProgressKey,
  type ExamAnswers,
} from "@/lib/tcf/exam-progress";
import type { TcfQuestionForDrill, TcfLevel, TcfExamAnswer } from "@/lib/actions/tcf";
import type { TcfPerLevel } from "@/lib/db/schema";
import type { TcfQuestionNote } from "@/lib/actions/settings";

interface ExamRunnerProps {
  questions: TcfQuestionForDrill[];
  skill: "listening" | "reading";
  testNumber: number;
  /** "G-1" or "1". */
  testLabel: string;
  initialIndex?: number;
  /** A guest on the TCF sample: the tutor shows as members only. */
  sampleOnly?: boolean;
  /** The user's notes on questions with a problem, by question id. */
  questionNotes?: Record<string, TcfQuestionNote>;
}

/** Single source of truth for exam scoring — used by both the results render
 *  and the persistence path so the two can never disagree. */
function computeScore(questions: TcfQuestionForDrill[], answers: Record<number, number>) {
  let correct = 0;
  const perLevel: TcfPerLevel = {};
  const perQuestion: TcfExamAnswer[] = [];
  questions.forEach((q, idx) => {
    const entry = (perLevel[q.level] ??= { correct: 0, total: 0 });
    entry.total++;
    const chosen = answers[idx];
    if (chosen === undefined) return; // unanswered — counted in total only
    const isCorrect = chosen === q.answer;
    if (isCorrect) {
      correct++;
      entry.correct++;
    }
    perQuestion.push({ questionId: q.id, chosen, correct: isCorrect });
  });
  return { correct, total: questions.length, perLevel, perQuestion };
}

function ScoreHeader({ testLabel, score }: { testLabel: string; score: ReturnType<typeof computeScore> }) {
  return (
    <div className="mb-8 rounded-[24px] border border-border bg-surface px-7 py-6">
      <p className="text-sm font-semibold text-muted-foreground">Result · Test {testLabel}</p>
      <p className="mt-2 text-[56px] font-extrabold leading-none tracking-[-0.04em] tabular-nums text-foreground">
        {score.correct}
        <span className="text-[22px] font-bold tracking-normal text-muted-foreground"> / {score.total}</span>
      </p>
      <div className="mt-6 space-y-2">
        {LEVEL_ORDER.filter((l) => score.perLevel[l]).map((l) => {
          const entry = score.perLevel[l]!;
          const pct = entry.total > 0 ? (entry.correct / entry.total) * 100 : 0;
          return (
            <div key={l} className="flex items-center gap-3">
              <LevelBadge level={l} className="w-10 justify-center text-[13px]" />
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full transition-[width]"
                  style={{ width: `${pct}%`, backgroundColor: levelBadgeStyle(l).backgroundColor }}
                />
              </div>
              <span className="w-12 shrink-0 text-right text-sm tabular-nums text-muted-foreground">
                {entry.correct}/{entry.total}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ExamRunner({ questions, skill, testNumber, testLabel, initialIndex = 0, questionNotes }: ExamRunnerProps) {
  const owner = useAccountId();
  const fullDuration = EXAM_DURATION_SECONDS[skill];
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [explanationOpen, setExplanationOpen] = useState(false);
  // answers[i] = chosen option index for questions[i]
  const [answers, setAnswers] = useState<ExamAnswers>({});
  const [finished, setFinished] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [restoredCount, setRestoredCount] = useState<number | null>(null);
  // The timer only runs once any saved progress has been read, so a reload never
  // overwrites the saved time with the full duration.
  const [ready, setReady] = useState(false);
  const [remaining, setRemaining] = useState(fullDuration);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const remainingRef = useRef(fullDuration);
  const audioRef = useRef<AudioPlayerHandle>(null);

  // Answers and time left survive a reload or leaving mid-exam: saved per test as they
  // change, restored on return, cleared on finish. Browser storage can be unavailable —
  // then the exam simply runs without it.
  const progressKey = examProgressKey(owner, skill, testLabel);
  const questionIds = useMemo(() => questions.map((question) => question.id), [questions]);
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(progressKey);
    } catch {}
    const restored = decodeExamProgress(raw, questionIds);
    const savedRemaining = decodeExamRemaining(raw, questionIds);
    const count = restored ? Object.keys(restored).length : 0;
    const frame = window.requestAnimationFrame(() => {
      if (restored && count > 0) {
        setAnswers(restored);
        setRestoredCount(count);
      }
      if (savedRemaining !== null) {
        remainingRef.current = savedRemaining;
        setRemaining(savedRemaining);
      }
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [progressKey, questionIds]);
  useEffect(() => {
    if (!ready || finished) return;
    if (Object.keys(answers).length === 0 && remaining === fullDuration) return;
    try {
      window.localStorage.setItem(progressKey, encodeExamProgress(questionIds, answers, remaining));
    } catch {}
  }, [ready, answers, remaining, finished, fullDuration, progressKey, questionIds]);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  function clearProgress() {
    try {
      window.localStorage.removeItem(progressKey);
    } catch {}
  }
  function restart() {
    clearProgress();
    setAnswers({});
    setRestoredCount(null);
    setCurrentIndex(0);
    setExplanationOpen(false);
    remainingRef.current = fullDuration;
    setRemaining(fullDuration);
    setPaused(false);
  }

  const byLevel = useMemo(() => {
    const groups: Partial<Record<TcfLevel, number[]>> = {};
    questions.forEach((q, idx) => {
      (groups[q.level] ??= []).push(idx);
    });
    return groups;
  }, [questions]);

  const answeredCount = Object.keys(answers).length;

  const score = useMemo(() => (finished ? computeScore(questions, answers) : null), [finished, answers, questions]);

  const tcfLocked = useFeatureLocked("tcf");
  const aiLocked = useFeatureLocked("ai");
  const tcfAiLocked = tcfLocked || aiLocked;
  const q = questions.length > 0 ? questions[currentIndex] : undefined;
  const chosen = q ? answers[currentIndex] : undefined;
  // A running exam has no dictionary or tutor: the pet sleeps until it is finished.
  useCompanionPage({ sleeping: !finished, ask: finished && q ? { questionId: q.id, chosen: chosen ?? null, revealed: true, locked: tcfAiLocked } : null });

  // Keep `?i=` pointed at the question on screen — shareable and reload-safe —
  // via the History API directly so paging through the exam never triggers a
  // server round-trip.
  useEffect(() => {
    if (!q) return;
    const url = new URL(window.location.href);
    const wanted = String(currentIndex + 1);
    if (url.searchParams.get("i") === wanted) return;
    url.searchParams.set("i", wanted);
    window.history.replaceState(null, "", url);
  }, [currentIndex, q]);

  function goTo(index: number) {
    if (index < 0 || index >= questions.length) return;
    setCurrentIndex(index);
    setExplanationOpen(false);
    setConfirmFinish(false);
    window.scrollTo({ top: 0 });
  }

  function choose(optionIndex: number) {
    if (finished) return;
    setAnswers((prev) => ({ ...prev, [currentIndex]: optionIndex }));
  }

  /** `timeUp` skips the unanswered-questions confirm: blanks are scored as wrong. */
  function handleFinish(timeUp = false) {
    if (!timeUp && !confirmFinish && answeredCount < questions.length) {
      setConfirmFinish(true);
      return;
    }
    setFinished(true);
    setConfirmFinish(false);
    setCurrentIndex(0);
    setRestoredCount(null);
    clearProgress();

    // Persist the run — total + per-level + per-question — so this signal
    // flows into Progress and the error loop (fire-and-forget).
    const result = computeScore(questions, answers);
    submitExamAttempt(owner, {
      setId: questions[0]?.setId ?? null,
      skill,
      testNumber,
      score: result.correct,
      total: result.total,
      perLevel: result.perLevel,
      answers: result.perQuestion,
    });
  }

  // The tick reads the latest answers through this ref when time runs out.
  const finishRef = useRef(handleFinish);
  useEffect(() => {
    finishRef.current = handleFinish;
  });
  const running = ready && !finished && !paused && visible;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const next = Math.max(0, remainingRef.current - 1);
      remainingRef.current = next;
      setRemaining(next);
      if (next === 0) finishRef.current(true);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useQuestionKeyboardNav({
    optionCount: q?.options.length ?? 0,
    onChoose: choose,
    onPrev: () => goTo(currentIndex - 1),
    onNext: () => goTo(currentIndex + 1),
    onPlayPause: skill === "listening" ? () => audioRef.current?.togglePlay() : undefined,
    onRewind: skill === "listening" ? () => audioRef.current?.rewind() : undefined,
    choiceLocked: finished,
  });

  if (!q) {
    return <div className="flex h-64 items-center justify-center text-muted-foreground">No questions available.</div>;
  }

  const audioOnly = q.type === "image" || q.type === "spoken_options";
  const isReadingSplit = q.type === "reading_mcq" && Boolean(q.passage);

  const navButtons = (mobile = false) => (
    <>
      <Button variant="outline" onClick={() => goTo(currentIndex - 1)} disabled={currentIndex === 0}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Previous
      </Button>
      <span className="flex items-center gap-2 text-sm tabular-nums text-muted-foreground">
        {mobile && !finished && (
          <>
            <span className={cn("font-mono font-semibold", remaining <= 60 ? "text-danger" : "text-foreground")}>
              {formatClock(remaining)}
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span>
          {currentIndex + 1} / {questions.length}
        </span>
      </span>
      <Button
        variant={finished ? "outline" : "default"}
        onClick={() => goTo(currentIndex + 1)}
        disabled={currentIndex === questions.length - 1}
      >
        Next
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </>
  );

  const questionColumn = (
    <div className="space-y-5">
      <p className="text-[19px] font-semibold leading-[1.45] text-foreground sm:text-[21px]">{frenchSpacing(q.questionText)}</p>

      {!isReadingSplit && <QuestionMedia question={q} ref={audioRef} />}

      <OptionList
        options={q.options}
        chosen={chosen}
        answer={q.answer}
        revealed={finished}
        audioOnly={audioOnly}
        onChoose={choose}
        why={finished && explanationOpen ? q.explanationMeta?.options : undefined}
      />

      {finished && q.explanationMeta && (
        <VerdictBar meta={q.explanationMeta} chosen={chosen} answer={q.answer} showKeyPoint />
      )}
      {finished && hasExplanationDetails(q.explanationMeta, q.explanation) && (
        <ExplanationToggle open={explanationOpen} onToggle={() => setExplanationOpen((open) => !open)} />
      )}

      <div className="mt-6 hidden items-center justify-between lg:flex">{navButtons(false)}</div>

      {finished && (
        <AnswerDetails question={q} explanationOpen={explanationOpen} showTranscript />
      )}
    </div>
  );

  return (
    <PracticeShell
      wide={isReadingSplit}
      sidebar={
        <ExamSidebar
          skill={skill}
          testLabel={testLabel}
          questions={questions}
          byLevel={byLevel}
          answers={answers}
          currentIndex={currentIndex}
          onSelect={goTo}
          finished={finished}
          remaining={remaining}
          paused={paused}
          onTogglePause={() => setPaused((value) => !value)}
          confirmFinish={confirmFinish}
          onFinish={() => handleFinish()}
          correct={score?.correct ?? null}
        />
      }
    >
      <div
        data-dict-source={finished ? `tcf:${q.id}` : undefined}
        data-dict-skill={finished ? skill : undefined}
        className={cn("pb-24 lg:pb-0", finished && "pb-28 lg:pb-20")}
      >
        {score && <ScoreHeader testLabel={testLabel} score={score} />}
        {restoredCount !== null && !finished && (
          <p role="status" className="mb-5 flex flex-wrap items-center gap-x-2 rounded-[14px] bg-accent-soft px-4 py-2.5 text-[15px] text-accent">
            <span className="tabular-nums">
              Exam resumed · {restoredCount} answer{restoredCount > 1 ? "s" : ""} restored
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={restart}
              className="rounded font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Start over
            </button>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
              {q.orderIndex}
            </span>
            <LevelBadge level={q.level} className="px-2 py-0.5 text-[13px]" />
            <span className="text-[15px] tabular-nums text-muted-foreground">
              Question {currentIndex + 1} of {questions.length}
            </span>
          </div>
          {finished && (
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold",
                chosen === q.answer ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
              )}
            >
              {chosen === q.answer ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" /> Correct
                </>
              ) : (
                <>
                  <X className="h-4 w-4" aria-hidden="true" /> {chosen === undefined ? "Unanswered" : "Incorrect"}
                </>
              )}
            </span>
          )}
        </div>

        <QuestionNote note={questionNotes?.[q.id]} answer={q.answer} />

        {isReadingSplit ? (
          <div className="mt-5 space-y-5 xl:grid xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] xl:items-start xl:gap-8 xl:space-y-0">
            <div className="xl:sticky xl:top-[calc(var(--site-header-height)+1.5rem)] xl:max-h-[calc(100dvh-var(--site-header-height)-3rem)] xl:overflow-y-auto xl:overscroll-contain">
              <QuestionMedia question={q} ref={audioRef} />
            </div>
            {questionColumn}
          </div>
        ) : (
          <div className="mt-5">{questionColumn}</div>
        )}

        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between border-t border-border/60 bg-background/95 px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur lg:hidden">
          {navButtons(true)}
        </div>
      </div>
    </PracticeShell>
  );
}
