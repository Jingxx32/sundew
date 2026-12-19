"use client";

import Link from "next/link";
import { ChevronLeft, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TACHE_RULES, formatMonth, type Tache } from "@/lib/tcf-writing/constants";
import { formatClock } from "./exam-sidebar";

/** Timer, the three tasks with live word counts, and "Finish" at the bottom. */
export function WritingExamSidebar({
  set,
  taches,
  words,
  currentIndex,
  onSelect,
  remaining,
  paused,
  onTogglePause,
  confirmFinish,
  empty,
  finishing,
  onFinish,
}: {
  set: { month: string; number: number };
  taches: Tache[];
  words: number[];
  currentIndex: number;
  onSelect: (index: number) => void;
  remaining: number;
  paused: boolean;
  onTogglePause: () => void;
  confirmFinish: boolean;
  empty: number;
  finishing: boolean;
  onFinish: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 lg:block">
        <div>
          <Link
            href="/practice/exams"
            className="flex w-fit items-center gap-1 rounded text-[15px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Mock exams
          </Link>
          <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] lg:mt-1.5 lg:text-2xl">
            {formatMonth(set.month)} · Set {set.number}
          </h2>
          <p className="hidden text-[15px] text-muted-foreground lg:mt-1 lg:block">Expression écrite · exam mode</p>
        </div>

        {/* Compact timer + finish controls below lg */}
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
          <Button variant="strong" size="sm" onClick={onFinish} disabled={finishing}>
            {confirmFinish ? "Confirm finish" : "Finish"}
          </Button>
        </div>
      </div>

      {confirmFinish && (
        <p className="text-xs leading-snug text-warning lg:hidden">
          {empty} task{empty > 1 ? "s" : ""} empty — tap Confirm finish to submit anyway.
        </p>
      )}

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

      {/* Compact 3-pill task switcher below lg */}
      <nav className="grid grid-cols-3 gap-1.5 lg:hidden" aria-label="Tasks">
        {taches.map((tache, index) => {
          const rules = TACHE_RULES[tache];
          const count = words[index];
          const inRange = count >= rules.minWords && count <= rules.maxWords;
          const overMax = count > rules.maxWords;
          return (
            <button
              key={tache}
              type="button"
              onClick={() => onSelect(index)}
              aria-current={index === currentIndex ? "true" : undefined}
              className={cn(
                "flex items-center justify-between gap-1.5 rounded-[10px] border px-2.5 py-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                index === currentIndex ? "border-2 border-primary text-primary" : "border-border text-foreground",
              )}
            >
              <span>Tâche {tache}</span>
              <span
                className={cn(
                  inRange ? "text-success" : overMax || count > 0 ? "text-warning" : "text-muted-foreground",
                )}
              >
                {count}w{inRange ? " ✓" : ""}
              </span>
            </button>
          );
        })}
      </nav>

      <nav className="-mr-1.5 hidden min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-0.5 pr-2 lg:block" aria-label="Tasks">
        {taches.map((tache, index) => {
          const rules = TACHE_RULES[tache];
          const count = words[index];
          const inRange = count >= rules.minWords && count <= rules.maxWords;
          const overMax = count > rules.maxWords;
          return (
            <button
              key={tache}
              type="button"
              onClick={() => onSelect(index)}
              aria-current={index === currentIndex ? "true" : undefined}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                index === currentIndex ? "border-2 border-primary" : "border-border hover:border-primary/40",
              )}
            >
              <span>
                <span className="block text-[15px] font-bold">Tâche {tache}</span>
                <span className="block text-[13px] tabular-nums text-muted-foreground">
                  {rules.kind} · {rules.minWords}–{rules.maxWords} words
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 text-sm font-semibold tabular-nums",
                  inRange
                    ? "text-success"
                    : overMax
                      ? "text-warning"
                      : count > 0 && count < rules.minWords
                        ? "text-warning"
                        : "text-muted-foreground",
                )}
              >
                {count}
                {inRange && " ✓"}
                {overMax && " !"}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="hidden space-y-2.5 lg:block">
        {confirmFinish && (
          <p className="text-sm leading-snug text-warning">
            {empty} task{empty > 1 ? "s" : ""} empty. Finish anyway?
          </p>
        )}
        <Button variant="strong" size="lg" className="w-full" onClick={onFinish} disabled={finishing}>
          {confirmFinish ? "Yes, finish and get feedback" : "Finish and get feedback"}
        </Button>
      </div>
    </>
  );
}
