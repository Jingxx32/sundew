"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, Pause, Play } from "lucide-react";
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

/** Timer, counts and every question number grouped by level; collapses cleanly below `lg`. */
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
  const [gridOpen, setGridOpen] = useState(false);
  const answeredCount = Object.keys(answers).length;
  const unanswered = questions.length - answeredCount;

  function select(index: number) {
    onSelect(index);
    setGridOpen(false);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 lg:block">
        <div>
          <Link
            href={`/${skill}/exams`}
            className="flex w-fit items-center gap-1 rounded text-[15px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Mock exams
          </Link>
          <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] lg:mt-1.5 lg:text-2xl">Test {testLabel}</h2>
          <p className="hidden text-[15px] text-muted-foreground lg:mt-1 lg:block">
            {SECTION_NAMES[skill]} · {finished ? "results" : "exam mode"}
          </p>
        </div>

        {/* Compact timer + finish controls on mobile/tablet so the question stays above the fold */}
        {!finished && (
          <div className="flex flex-wrap items-center gap-2 lg:hidden">
            <div className="flex items-center gap-2 rounded-full bg-surface-blue px-3 py-1.5">
              <span
                className={cn("font-mono text-base font-bold tabular-nums", remaining <= 60 ? "text-danger" : "text-foreground")}
                role="timer"
                aria-live="off"
              >
                {formatClock(remaining)}
              </span>
              <button
                type="button"
                onClick={onTogglePause}
                aria-label={paused ? "Resume timer" : "Pause timer"}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            </div>
            <Button variant="strong" size="sm" onClick={onFinish}>
              {confirmFinish ? "Confirm finish" : "Finish"}
            </Button>
          </div>
        )}
      </div>

      {!finished && confirmFinish && (
        <p className="text-xs leading-snug text-warning lg:hidden">
          {unanswered} question{unanswered > 1 ? "s" : ""} unanswered — tap Confirm finish to submit anyway.
        </p>
      )}

      {!finished && (
        <div className="hidden items-center justify-between rounded-[14px] bg-surface-blue px-4 py-3.5 lg:flex">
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

      <div className="hidden grid-cols-2 gap-2.5 lg:grid">
        {finished && correct !== null ? (
          <>
            <SidebarStat label="Score">
              {correct} <small className="text-lg font-bold tracking-normal text-muted-foreground">/ {questions.length}</small>
            </SidebarStat>
            <SidebarStat label="Missed">{questions.length - correct}</SidebarStat>
          </>
        ) : (
          <>
            <SidebarStat label="Answered">
              {answeredCount} <small className="text-lg font-bold tracking-normal text-muted-foreground">/ {questions.length}</small>
            </SidebarStat>
            <SidebarStat label="Left">{unanswered}</SidebarStat>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => setGridOpen((open) => !open)}
        aria-expanded={gridOpen}
        className="flex items-center justify-between rounded-[12px] border border-border bg-surface-muted/50 px-4 py-2.5 text-[15px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 lg:hidden"
      >
        <span>
          {finished && correct !== null
            ? `Questions · Score ${correct} / ${questions.length}`
            : `All questions · ${answeredCount} / ${questions.length} answered`}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", gridOpen && "rotate-180")} aria-hidden="true" />
      </button>

      <nav
        className={cn(
          "-mr-1.5 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-0.5 pr-2 lg:block",
          gridOpen ? "block max-h-[48dvh]" : "hidden",
        )}
        aria-label="Questions"
      >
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
                    onClick={() => select(idx)}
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
        <div className="hidden space-y-2.5 lg:block">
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
