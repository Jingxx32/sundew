"use client";

import Link from "next/link";
import { ChevronLeft, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TcfLevel, TcfQuestionForDrill } from "@/lib/actions/tcf";
import { LEVEL_ORDER, SECTION_NAMES } from "@/lib/tcf/display";
import type { ExamAnswers } from "@/lib/tcf/exam-progress";
import { LevelBadge } from "./level-badge";
import { SidebarStat } from "./practice-shell";

export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

interface ExamSidebarProps {
  skill: "listening" | "reading";
  testLabel: string;
  questions: TcfQuestionForDrill[];
  byLevel: Partial<Record<TcfLevel, number[]>>;
  answers: ExamAnswers;
  currentIndex: number;
  onSelect: (index: number) => void;
  finished: boolean;
  remaining: number;
  paused: boolean;
  onTogglePause: () => void;
  confirmFinish: boolean;
  onFinish: () => void;
  /** Correct answers, once finished. */
  correct: number | null;
}

/** Timer, counts and every question number grouped by level; "Finish" at the bottom. */
export function ExamSidebar({
  skill,
  testLabel,
  questions,
  byLevel,
  answers,
  currentIndex,
  onSelect,
  finished,
  remaining,
  paused,
  onTogglePause,
  confirmFinish,
  onFinish,
  correct,
}: ExamSidebarProps) {
  const answeredCount = Object.keys(answers).length;
  const unanswered = questions.length - answeredCount;

  return (
    <>
      <div>
        <Link href={`/${skill}/exams`} className="flex w-fit items-center gap-1 text-[15px] text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Mock exams
        </Link>
        <h2 className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">Test {testLabel}</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">
          {SECTION_NAMES[skill]} · {finished ? "results" : "exam mode"}
        </p>
      </div>

      {!finished && (
        <div className="flex items-center justify-between rounded-[14px] bg-surface-blue px-4 py-3.5">
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Time left</p>
            <p
              className={cn("mt-1.5 font-mono text-[34px] font-bold leading-none tabular-nums", remaining <= 60 && "text-danger")}
              role="timer"
              aria-live="off"
            >
              {formatClock(remaining)}
            </p>
          </div>
          <Button variant="outline" size="sm" className="h-9 px-4 text-sm" onClick={onTogglePause}>
            {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            {paused ? "Resume" : "Pause"}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {finished && correct !== null ? (
          <>
            <SidebarStat label="Score">
              {correct} <small className="text-lg font-bold tracking-normal text-subtle-foreground">/ {questions.length}</small>
            </SidebarStat>
            <SidebarStat label="Missed">{questions.length - correct}</SidebarStat>
          </>
        ) : (
          <>
            <SidebarStat label="Answered">
              {answeredCount} <small className="text-lg font-bold tracking-normal text-subtle-foreground">/ {questions.length}</small>
            </SidebarStat>
            <SidebarStat label="Left">{unanswered}</SidebarStat>
          </>
        )}
      </div>

      <nav className="-mr-1.5 min-h-0 flex-1 space-y-3 overflow-y-auto p-0.5 pr-2" aria-label="Questions">
        {LEVEL_ORDER.filter((level) => byLevel[level]).map((level) => (
          <div key={level}>
            <LevelBadge level={level} className="mb-2 px-2 py-0.5 text-[13px]" />
            <div className="grid grid-cols-6 gap-[7px]">
              {byLevel[level]!.map((idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = answers[idx] !== undefined;
                const isCorrect = finished && answers[idx] === questions[idx].answer;
                return (
                  <button
                    key={questions[idx].id}
                    type="button"
                    onClick={() => onSelect(idx)}
                    aria-current={isCurrent ? "true" : undefined}
                    aria-label={`Question ${questions[idx].orderIndex}${finished ? (isCorrect ? ", correct" : ", incorrect") : isAnswered ? ", answered" : ", unanswered"}`}
                    className={cn(
                      "grid aspect-square place-items-center rounded-[10px] border text-[15px] font-semibold tabular-nums transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      isCurrent
                        ? "border-2 border-primary text-primary"
                        : finished
                          ? isCorrect
                            ? "border-success/25 bg-success-soft text-success"
                            : "border-danger/25 bg-danger-soft text-danger"
                          : isAnswered
                            ? "border-primary/25 bg-accent-soft text-primary"
                            : "border-border text-foreground hover:border-primary/40",
                    )}
                  >
                    {questions[idx].orderIndex}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!finished && (
        <div className="space-y-2.5">
          {confirmFinish && (
            <p className="text-sm leading-snug text-warning">
              {unanswered} question{unanswered > 1 ? "s" : ""} unanswered. Finish anyway?
            </p>
          )}
          <Button variant="strong" size="lg" className="w-full" onClick={onFinish}>
            {confirmFinish ? "Yes, finish and see score" : "Finish and see score"}
          </Button>
        </div>
      )}
    </>
  );
}
