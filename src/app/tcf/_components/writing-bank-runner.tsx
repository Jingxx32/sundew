"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { submitWritingBankTask, type WritingTaskText } from "@/lib/actions/tcf-writing";
import { TACHE_RULES, formatMonth, type Tache } from "@/lib/tcf-writing/constants";
import { WritingForm } from "@/app/(main)/practice/_components/writing-form";
import { PracticeShell } from "./practice-shell";
import { WritingBankSidebar } from "./writing-bank-sidebar";
import { WritingPrompt } from "./writing-prompt";

/** One Tâche's task bank: the numbered list beside the current task and an answer box. */
export function WritingBankRunner({
  tache,
  tasks,
  currentIndex,
  task,
}: {
  tache: Tache;
  tasks: Array<{ id: string; done: boolean }>;
  currentIndex: number;
  task: WritingTaskText;
}) {
  const [showTranslation, setShowTranslation] = useState(false);
  const rules = TACHE_RULES[tache];
  const prev = tasks[currentIndex - 1];
  const next = tasks[currentIndex + 1];
  const href = (id: string) => `/tcf/writing/bank?tache=${tache}&q=${id}`;
  const navClass = "aria-disabled:pointer-events-none aria-disabled:opacity-50";

  return (
    <PracticeShell sidebar={<WritingBankSidebar tache={tache} tasks={tasks} currentIndex={currentIndex} />}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
              {currentIndex + 1}
            </span>
            <Chip variant="accent" className="px-2.5 py-0.5 text-[13px] font-semibold">
              Tâche {tache}
            </Chip>
            <span className="text-[15px] text-muted-foreground">
              Last seen {formatMonth(task.lastSeen)} · appeared {task.timesSeen}×
            </span>
          </div>
          {task.translationEn && (
            <Button variant="outline" size="sm" className="h-9 px-4 text-sm" onClick={() => setShowTranslation((on) => !on)}>
              {showTranslation ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              {showTranslation ? "Hide translation" : "Show translation"}
            </Button>
          )}
        </div>

        <WritingPrompt task={task} showTranslation={showTranslation} />

        <div>
          <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">Your response</div>
          <WritingForm
            key={task.id}
            taskId={task.id}
            minWordCount={rules.minWords}
            maxWordCount={rules.maxWords}
            onSubmit={(text) => submitWritingBankTask(task.id, text)}
          />
        </div>

        <div className="flex items-center justify-between border-t border-border pt-5">
          <Button asChild variant="outline">
            <Link href={prev ? href(prev.id) : "#"} aria-disabled={!prev} tabIndex={prev ? undefined : -1} className={cn(navClass)}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Link>
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            {currentIndex + 1} / {tasks.length}
          </span>
          <Button asChild variant="outline">
            <Link href={next ? href(next.id) : "#"} aria-disabled={!next} tabIndex={next ? undefined : -1} className={cn(navClass)}>
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </PracticeShell>
  );
}
