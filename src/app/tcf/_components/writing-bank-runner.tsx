"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, Sparkles } from "lucide-react";
import { useFeatureLocked } from "@/components/access-context";
import { useCompanionPage } from "@/components/companion/companion-provider";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { submitWritingBankTask, type WritingScenario, type WritingTaskText } from "@/lib/actions/tcf-writing";
import {
  getWritingCoachSession,
  startWritingCoachSession,
  type WritingCoachSessionDTO,
} from "@/lib/actions/tcf-writing-coach";
import { REGISTER_LABELS, TACHE_RULES, formatMonth, scenarioTag, type Tache } from "@/lib/tcf-writing/constants";
import type { PastAnswer } from "@/lib/actions/tasks";
import { PastAnswers } from "@/app/(main)/practice/_components/past-answers";
import { WritingForm } from "@/app/(main)/practice/_components/writing-form";
import { userErrorMessage } from "@/lib/user-error";
import { PracticeShell } from "./practice-shell";
import { bankHref, type BankFilter } from "@/lib/tcf-writing/bank-href";
import { WritingBankSidebar, type BankCategories, type BankItem } from "./writing-bank-sidebar";
import { WritingCoachKit } from "./writing-coach-kit";
import { WritingCoachPanel } from "./writing-coach-panel";
import { WritingPrompt } from "./writing-prompt";
import { WritingSplit } from "./writing-split";

/**
 * One Tâche's task bank: the list beside the current task and an answer box. In a category
 * the list holds scenarios, and the current one's other wordings sit above the task.
 */
export function WritingBankRunner({
  tache,
  items,
  currentIndex,
  task,
  pastAnswers,
  filter,
  categories,
  scenario,
}: {
  tache: Tache;
  items: BankItem[];
  currentIndex: number;
  task: WritingTaskText;
  /** The learner's earlier answers to this task. */
  pastAnswers: PastAnswer[];
  filter: BankFilter;
  categories: BankCategories | null;
  scenario: WritingScenario | null;
}) {
  const [showTranslation, setShowTranslation] = useState(false);
  const [coachOpenForTaskId, setCoachOpenForTaskId] = useState<string | null>(null);
  const [storedCoachSession, setStoredCoachSession] = useState<WritingCoachSessionDTO | null>(null);
  const [coachErrorState, setCoachErrorState] = useState<{ taskId: string; message: string } | null>(null);
  const [coachPending, startCoachTransition] = useTransition();
  const aiLocked = useFeatureLocked("ai");
  const coachEnabled = tache === 1 && !aiLocked;
  // The learner reads a task and writes here: the pet stays put.
  useCompanionPage({ still: true });

  const coachOpen = coachOpenForTaskId === task.id;
  const coachSession = storedCoachSession?.taskId === task.id ? storedCoachSession : null;
  const coachError = coachErrorState?.taskId === task.id ? coachErrorState.message : null;

  const rules = TACHE_RULES[tache];
  const prev = items[currentIndex - 1];
  const next = items[currentIndex + 1];
  const href = (id: string) => bankHref(tache, filter, id);
  const tagLabel = scenario && scenarioTag(tache, scenario.tag)?.label;
  const navClass = "aria-disabled:pointer-events-none aria-disabled:opacity-50";

  useEffect(() => {
    if (!coachEnabled) return;
    let active = true;
    getWritingCoachSession(task.id)
      .then((existing) => {
        if (active) setStoredCoachSession(existing);
      })
      .catch(() => {
        // Non-fatal: learner can still start a session via the button.
      });
    return () => {
      active = false;
    };
  }, [task.id, coachEnabled]);

  function openCoach(reset = false) {
    if (!coachEnabled || coachPending) return;
    setCoachErrorState(null);
    if (!reset && coachSession) {
      setCoachOpenForTaskId(task.id);
      return;
    }
    startCoachTransition(async () => {
      try {
        const nextSession = await startWritingCoachSession(task.id, { reset });
        setStoredCoachSession(nextSession);
        setCoachOpenForTaskId(task.id);
      } catch (err) {
        setCoachErrorState({
          taskId: task.id,
          message: userErrorMessage(err, "Couldn't start the writing coach. Try again."),
        });
      }
    });
  }

  return (
    <PracticeShell
      wide={tache === 3}
      sidebar={<WritingBankSidebar tache={tache} items={items} currentIndex={currentIndex} filter={filter} categories={categories} />}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
              {currentIndex + 1}
            </span>
            <span className="text-[15px] text-muted-foreground">
              Last seen {formatMonth(task.lastSeen)} · appeared {task.timesSeen}×
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {coachEnabled && (
              <Button
                variant={coachOpen ? "default" : "outline"}
                size="sm"
                className="h-9 px-4 text-sm"
                onClick={() => (coachOpen ? setCoachOpenForTaskId(null) : openCoach(false))}
                disabled={coachPending}
              >
                {coachPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {coachOpen ? "Answer box" : coachSession ? "Resume coach" : "Coach me first"}
              </Button>
            )}
            {task.translationEn && (
              <Button variant="outline" size="sm" className="h-9 px-4 text-sm" onClick={() => setShowTranslation((on) => !on)}>
                {showTranslation ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                {showTranslation ? "Hide translation" : "Show translation"}
              </Button>
            )}
          </div>
        </div>
        {coachError && <p className="text-xs text-danger">{coachError}</p>}

        {scenario && (
          <div className="space-y-2.5 rounded-[14px] bg-surface-muted px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold">{scenario.title}</span>
              {tagLabel && <Chip>{tagLabel}</Chip>}
              {scenario.register && (
                <Chip>{REGISTER_LABELS[scenario.register as keyof typeof REGISTER_LABELS] ?? scenario.register}</Chip>
              )}
              {scenario.format === "reply" && <Chip>Reply to a message</Chip>}
            </div>
            {scenario.tasks.length > 1 && (
              <nav className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground" aria-label="Wordings">
                <span className="mr-1">Wordings</span>
                {scenario.tasks.map((wording, index) => (
                  <Link
                    key={wording.id}
                    href={href(wording.id)}
                    aria-current={wording.id === task.id ? "true" : undefined}
                    aria-label={`Wording ${index + 1}${wording.done ? ", done" : ""}`}
                    className={cn(
                      "grid h-8 min-w-8 place-items-center rounded-[8px] border px-1.5 text-[13px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      wording.id === task.id
                        ? "border-2 border-primary text-primary"
                        : wording.done
                          ? "border-success/25 bg-success-soft text-success"
                          : "border-border bg-surface text-foreground hover:border-primary/40",
                    )}
                  >
                    {index + 1}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        )}

        <WritingSplit
          split={tache === 3}
          task={
            <>
              <WritingPrompt task={task} showTranslation={showTranslation} />
              <PastAnswers key={task.id} answers={pastAnswers} />
            </>
          }
          answer={
            <>
              {coachOpen && coachSession && (
                <WritingCoachPanel
                  key={coachSession.id}
                  session={coachSession}
                  onSessionChange={setStoredCoachSession}
                  onReset={() => openCoach(true)}
                  onExitToRewrite={() => setCoachOpenForTaskId(null)}
                  resetting={coachPending}
                />
              )}
              <div className={cn(coachOpen && coachSession && "hidden")}>
                <div className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-accent">Your response</div>
                {coachSession?.ideaMap && (
                  <WritingCoachKit
                    ideaMap={coachSession.ideaMap}
                    article={coachSession.article}
                    articleWords={coachSession.articleWords}
                    onOpenCoach={() => openCoach(false)}
                  />
                )}
                <WritingForm
                  key={task.id}
                  taskId={task.id}
                  minWordCount={rules.minWords}
                  maxWordCount={rules.maxWords}
                  onSubmit={(text) => submitWritingBankTask(task.id, text)}
                  tall={tache === 3}
                />
              </div>
            </>
          }
        />

        <div className="flex items-center justify-between border-t border-border pt-5">
          <Button asChild variant="outline">
            <Link href={prev ? href(prev.id) : "#"} aria-disabled={!prev} tabIndex={prev ? undefined : -1} className={cn(navClass)}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Link>
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            {currentIndex + 1} / {items.length}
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
