"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { TACHES, TACHE_RULES, type Tache } from "@/lib/tcf-writing/constants";
import { SidebarStat } from "./practice-shell";

/** Every task of one Tâche as a numbered grid; the grid scrolls inside the sidebar. */
export function WritingBankSidebar({
  tache,
  tasks,
  currentIndex,
}: {
  tache: Tache;
  tasks: Array<{ id: string; done: boolean }>;
  currentIndex: number;
}) {
  // Below md the grid sits above the task, so it starts closed.
  const [gridOpen, setGridOpen] = useState(false);
  const rules = TACHE_RULES[tache];
  const done = tasks.filter((task) => task.done).length;

  return (
    <>
      <div>
        <Link href="/practice" className="flex w-fit items-center gap-1 text-[15px] text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Writing
        </Link>
        <h2 className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">Task bank</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">
          Tâche {tache} · {rules.kind} · {rules.minWords}–{rules.maxWords} words
        </p>
      </div>

      <nav className="grid grid-cols-3 gap-1.5" aria-label="Tâches">
        {TACHES.map((tab) => (
          <Link
            key={tab}
            href={`/tcf/writing/bank?tache=${tab}`}
            aria-current={tab === tache ? "page" : undefined}
            className={cn(
              "rounded-[10px] border py-2 text-center text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              tab === tache
                ? "border-foreground bg-foreground text-surface"
                : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
            )}
          >
            Tâche {tab}
          </Link>
        ))}
      </nav>

      <div className="hidden grid-cols-2 gap-2.5 md:grid">
        <SidebarStat label="Not done">{tasks.length - done}</SidebarStat>
        <SidebarStat label="Done">{done}</SidebarStat>
      </div>

      <button
        type="button"
        onClick={() => setGridOpen((open) => !open)}
        aria-expanded={gridOpen}
        className="flex items-center justify-between rounded-[12px] border border-border bg-surface-muted/50 px-4 py-2.5 text-[15px] font-semibold md:hidden"
      >
        <span>
          All tasks · {tasks.length}
          <span className="ml-2 text-xs font-medium text-muted-foreground">
            ({done} done · {tasks.length - done} left)
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", gridOpen && "rotate-180")} aria-hidden="true" />
      </button>

      <div className={cn("min-h-0 flex-1 flex-col md:flex", gridOpen ? "flex" : "hidden")}>
        <div className="mb-2.5 hidden items-baseline justify-between text-sm text-muted-foreground md:flex">
          <span className="font-semibold">All tasks · newest first</span>
          <span>{tasks.length}</span>
        </div>
        <div className="-mr-1.5 min-h-0 flex-1 overflow-y-auto p-0.5 pr-2">
          <div className="grid grid-cols-6 gap-[7px]">
            {tasks.map((task, index) => {
              const isCurrent = index === currentIndex;
              return (
                <Link
                  key={task.id}
                  href={`/tcf/writing/bank?tache=${tache}&q=${task.id}`}
                  onClick={() => setGridOpen(false)}
                  aria-label={`Task ${index + 1}${task.done ? ", done" : ""}`}
                  aria-current={isCurrent ? "true" : undefined}
                  className={cn(
                    "grid aspect-square place-items-center rounded-[10px] border text-[15px] font-semibold tabular-nums transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                    isCurrent
                      ? "border-2 border-primary text-primary"
                      : task.done
                        ? "border-success/25 bg-success-soft text-success"
                        : "border-border text-foreground hover:border-primary/40",
                  )}
                >
                  {index + 1}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div className="hidden flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground md:flex">
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border border-success bg-success-soft" aria-hidden="true" />
          Done
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border-2 border-primary" aria-hidden="true" />
          Current
        </span>
      </div>
    </>
  );
}
