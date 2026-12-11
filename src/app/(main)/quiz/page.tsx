import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Chip } from "@/components/ui/chip";
import { listQuizSets, type QuizSetListItem } from "@/lib/actions/quiz";
import { ImportQuizDialog } from "./_components/import-dialog";
import { QuizFilters } from "./_components/quiz-filters";
import { pageGate } from "@/lib/access/page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Quiz and cloze" };

export default async function QuizPage({
  searchParams,
}: {
  searchParams: Promise<{ exam?: string; section?: string }>;
}) {
  const locked = await pageGate("quiz");
  if (locked) return locked;
  const { exam, section } = await searchParams;

  const [sets, allSets] = await Promise.all([
    listQuizSets({ exam, section }),
    listQuizSets(),
  ]);

  const exams = [...new Set(allSets.map((s) => s.exam))].sort();
  const totalQuestions = allSets.reduce((sum, s) => sum + s.questionCount, 0);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
            Quiz
          </h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            {allSets.length === 0
              ? "Objective practice — exam papers, dictation and drills live here"
              : `${allSets.length} ${allSets.length === 1 ? "set" : "sets"} · ${totalQuestions} questions`}
          </p>
        </div>
        <ImportQuizDialog />
      </header>

      <Suspense>
        <QuizFilters exams={exams} />
      </Suspense>

      <div className="mb-3 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {exam || section
          ? `${sets.length} result${sets.length === 1 ? "" : "s"}`
          : "All sets"}
      </div>
      {sets.length === 0 ? (
        <EmptyState filtered={!!(exam || section)} />
      ) : (
        <div className="space-y-3">
          {sets.map((set) => (
            <QuizSetCard key={set.id} set={set} />
          ))}
        </div>
      )}
    </div>
  );
}

function QuizSetCard({ set }: { set: QuizSetListItem }) {
  return (
    <Link
      href={`/quiz/${set.id}`}
      className="group block rounded-[20px] border border-border bg-surface px-6 py-5 shadow-card transition-colors hover:border-accent/35 hover:bg-surface-blue/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold tracking-[-0.015em] text-foreground transition-colors group-hover:text-accent">
            {set.title}
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {set.questionCount} {set.questionCount === 1 ? "question" : "questions"}
            {set.source ? ` · ${set.source}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Chip variant="accent">
            {set.exam}
            {set.number != null ? ` nº${set.number}` : ""}
          </Chip>
          <Chip>{set.section}</Chip>
          {set.latestAttempt && (
            <Chip
              variant={
                set.latestAttempt.score / Math.max(set.latestAttempt.total, 1) >= 0.7
                  ? "success"
                  : "warning"
              }
            >
              {set.latestAttempt.score}/{set.latestAttempt.total}
            </Chip>
          )}
          <ChevronRight
            className="ml-1 h-4 w-4 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
            aria-hidden="true"
          />
        </div>
      </div>
    </Link>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="rounded-[24px] border border-dashed border-border bg-surface/60 px-8 py-16 text-center">
      <p className="text-xl font-bold tracking-[-0.015em] text-foreground">
        {filtered ? "No sets match this filter." : "No quiz sets yet."}
      </p>
      <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted-foreground">
        {filtered
          ? "Try a different exam or section filter."
          : "Click Import to turn a TCF reading PDF into a practice set."}
      </p>
    </div>
  );
}
