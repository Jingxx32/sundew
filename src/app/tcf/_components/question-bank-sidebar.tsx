"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TcfLevel, TcfQuestionForDrill } from "@/lib/actions/tcf";
import type { TcfLearningStatus } from "@/lib/tcf/learning";
import { formatLocations, LEVEL_ORDER, SKILL_LABELS, STATUS_LABELS } from "@/lib/tcf/display";
import { SidebarStat } from "./practice-shell";

interface QuestionBankSidebarProps {
  skill: "listening" | "reading";
  level: TcfLevel;
  /** Levels that have questions for this caller; the others show as disabled tabs. */
  levels: TcfLevel[];
  questions: TcfQuestionForDrill[];
  currentIndex: number;
  onSelect: (index: number) => void;
  statusByQuestion: Record<string, TcfLearningStatus>;
  completedIds: Set<string>;
  /** Questions done in this bank, counted once by the runner so every counter agrees. */
  done: number;
}

/** Every question of the level as a numbered grid; the grid scrolls inside the sidebar. */
export function QuestionBankSidebar({
  skill,
  level,
  levels,
  questions,
  currentIndex,
  onSelect,
  statusByQuestion,
  completedIds,
  done,
}: QuestionBankSidebarProps) {
  // Below md the grid sits above the question, so it starts closed.
  const [gridOpen, setGridOpen] = useState(false);

  function select(index: number) {
    onSelect(index);
    setGridOpen(false);
  }

  return (
    <>
      <div>
        <Link href={`/${skill}`} className="flex w-fit items-center gap-1 rounded text-[15px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {SKILL_LABELS[skill]}
        </Link>
        <h2 className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">Question bank</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">{level}</p>
      </div>

      <nav className="grid grid-cols-6 gap-1.5" aria-label="Levels">
        {LEVEL_ORDER.map((tab) => {
          const className = "rounded-[10px] border py-2 text-center text-[15px] font-bold";
          if (!levels.includes(tab)) {
            return (
              <span key={tab} className={cn(className, "border-border text-muted-foreground opacity-45")} aria-disabled="true">
                {tab}
              </span>
            );
          }
          return (
            <Link
              key={tab}
              href={`/tcf/drill?skill=${skill}&level=${tab}`}
              aria-current={tab === level ? "page" : undefined}
              className={cn(
                className,
                "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                tab === level
                  ? "border-foreground bg-foreground text-surface"
                  : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
              )}
            >
              {tab}
            </Link>
          );
        })}
      </nav>

      <div className="hidden grid-cols-2 gap-2.5 lg:grid">
        <SidebarStat label="Not done">{questions.length - done}</SidebarStat>
        <SidebarStat label="Done">{done}</SidebarStat>
      </div>

      <button
        type="button"
        onClick={() => setGridOpen((open) => !open)}
        aria-expanded={gridOpen}
        className="flex items-center justify-between rounded-[12px] border border-border bg-surface-muted/50 px-4 py-2.5 text-[15px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 lg:hidden"
      >
        <span>
          All questions · {questions.length}
          <span className="ml-2 text-xs font-medium text-muted-foreground">
            ({done} done · {questions.length - done} left)
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", gridOpen && "rotate-180")} aria-hidden="true" />
      </button>

      <div className={cn("min-h-0 flex-1 flex-col lg:flex", gridOpen ? "flex max-h-[48dvh]" : "hidden")}>
        <div className="mb-2.5 hidden items-baseline justify-between text-sm tabular-nums text-muted-foreground lg:flex">
          <span className="font-semibold">All questions</span>
          <span>{questions.length}</span>
        </div>
        <div className="-mr-1.5 min-h-0 flex-1 overflow-y-auto overscroll-contain p-0.5 pr-2">
          <div className="grid grid-cols-6 gap-[7px]">
            {questions.map((question, index) => {
              const status = statusByQuestion[question.id] ?? "unseen";
              const isCurrent = index === currentIndex;
              return (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => select(index)}
                  title={`Test ${question.testLabel} · Q${question.orderIndex}${question.alsoIn?.length ? ` (also in ${formatLocations(question.alsoIn)})` : ""} · ${STATUS_LABELS[status]}`}
                  aria-label={`Question ${index + 1}, test ${question.testLabel} question ${question.orderIndex}, ${STATUS_LABELS[status]}`}
                  aria-current={isCurrent ? "true" : undefined}
                  className={cn(
                    "grid aspect-square place-items-center rounded-[10px] border text-[15px] font-semibold tabular-nums transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    isCurrent
                      ? "border-2 border-primary text-primary"
                      : status === "needs_review"
                        ? "border-danger/25 bg-danger-soft text-danger"
                        : status === "in_progress" || status === "stable"
                          ? "border-success/25 bg-success-soft text-success"
                          : completedIds.has(question.id)
                            ? "border-border bg-surface-muted text-muted-foreground"
                            : "border-border text-foreground hover:border-primary/40",
                  )}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="hidden flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground lg:flex">
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border border-success bg-success-soft" aria-hidden="true" />
          Correct
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border border-danger bg-danger-soft" aria-hidden="true" />
          To retry
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border-2 border-primary" aria-hidden="true" />
          Current
        </span>
      </div>
    </>
  );
}
