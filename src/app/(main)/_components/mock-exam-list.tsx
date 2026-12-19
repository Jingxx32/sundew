"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Lock } from "lucide-react";
import { useAccountId } from "@/components/account-session";
import { Button } from "@/components/ui/button";
import { SKILL_LABELS } from "@/lib/tcf/display";
import { examProgressKey, peekExamProgress } from "@/lib/tcf/exam-progress";
import { cn } from "@/lib/utils";

export type MockExamRow = {
  id: string;
  label: string;
  free: boolean;
  locked: boolean;
  totalCount: number;
  examRuns: number;
  /** ISO date: rows cross from the server component. */
  lastExam: { score: number; total: number; answeredAt: string } | null;
  bestExam: { score: number; total: number } | null;
};

type Filter = "all" | "in_progress" | "not_started" | "completed";
type Status = Exclude<Filter, "all">;
type Saved = { answered: number; savedAt: number | null };

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "in_progress", label: "In progress" },
  { value: "not_started", label: "Not started" },
  { value: "completed", label: "Completed" },
];

const shortDate = (date: Date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const ratio = (exam: { score: number; total: number }) => exam.score / Math.max(exam.total, 1);

/**
 * "In progress" comes from the exam save in this browser, so it is read after mount and
 * does not follow the learner across devices.
 */
export function MockExamList({ skill, rows }: { skill: "listening" | "reading"; rows: MockExamRow[] }) {
  const owner = useAccountId();
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    const found: Record<string, Saved> = {};
    for (const row of rows) {
      if (row.locked) continue;
      try {
        const progress = peekExamProgress(window.localStorage.getItem(examProgressKey(owner, skill, row.label)));
        if (progress) found[row.id] = progress;
      } catch {}
    }
    const frame = window.requestAnimationFrame(() => setSaved(found));
    return () => window.cancelAnimationFrame(frame);
  }, [owner, skill, rows]);

  // A save in progress wins over an earlier finished run: the learner is mid-retake.
  const statusOf = (row: MockExamRow): Status =>
    saved[row.id] ? "in_progress" : row.examRuns > 0 ? "completed" : "not_started";
  const counts: Record<Filter, number> = { all: rows.length, in_progress: 0, not_started: 0, completed: 0 };
  for (const row of rows) counts[statusOf(row)] += 1;

  const completed = rows.filter((row) => row.examRuns > 0).length;
  const best = rows
    .flatMap((row) => (row.bestExam ? [row.bestExam] : []))
    .sort((a, b) => ratio(b) - ratio(a))[0];
  const visible = rows.filter((row) => filter === "all" || statusOf(row) === filter);
  const groups = [
    { title: "Free tests", all: rows.filter((row) => row.free), shown: visible.filter((row) => row.free) },
    { title: "Member tests", all: rows.filter((row) => !row.free), shown: visible.filter((row) => !row.free) },
  ].filter((group) => group.shown.length > 0);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <Link href={`/${skill}`} className="flex w-fit items-center gap-1 text-[15px] text-muted-foreground hover:text-foreground">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {SKILL_LABELS[skill]}
          </Link>
          <h1 className="mt-2 text-[40px] leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Mock exams</h1>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:gap-3.5">
          <HeaderStat label="Completed">
            {completed} <small className="text-lg font-bold tracking-normal text-muted-foreground">/ {rows.length}</small>
          </HeaderStat>
          <HeaderStat label="Best score">
            {best ? (
              <>
                {best.score} <small className="text-lg font-bold tracking-normal text-muted-foreground">/ {best.total}</small>
              </>
            ) : (
              "—"
            )}
          </HeaderStat>
        </div>
      </div>

      <div className="mb-4 mt-8 flex flex-wrap gap-2" role="group" aria-label="Filter tests">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={cn(
              "rounded-full border px-4 py-2 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              filter === value
                ? "border-foreground bg-foreground text-surface"
                : "border-border bg-surface text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            <span className="ml-1.5 tabular-nums opacity-70">{counts[value]}</span>
          </button>
        ))}
      </div>

      {groups.length === 0 && (
        <p className="rounded-[24px] border border-dashed border-border px-8 py-12 text-center text-base text-muted-foreground">
          {rows.length === 0 ? "No tests available yet." : "No tests match this filter."}
        </p>
      )}

      {groups.map((group) => (
        <section key={group.title} className="mt-4 overflow-hidden rounded-[24px] border border-border bg-surface">
          <div className="flex items-baseline justify-between border-b border-border px-5 py-4 sm:px-7 sm:py-5">
            <h2 className="text-xl font-bold">{group.title}</h2>
            <span className="text-[15px] tabular-nums text-muted-foreground">
              Completed {group.all.filter((row) => row.examRuns > 0).length} / {group.all.length}
            </span>
          </div>
          <ul className="divide-y divide-border">
            {group.shown.map((row) => (
              <ExamRowItem key={row.id} skill={skill} row={row} status={statusOf(row)} saved={saved[row.id]} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function HeaderStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[18px] border border-border bg-surface px-4 py-3.5 sm:min-w-[150px] sm:px-[22px] sm:py-4">
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className="mt-2 text-[32px] font-extrabold leading-none tracking-[-0.04em] tabular-nums sm:text-[40px]">{children}</p>
    </div>
  );
}

function ExamRowItem({
  skill,
  row,
  status,
  saved,
}: {
  skill: "listening" | "reading";
  row: MockExamRow;
  status: Status;
  saved: Saved | undefined;
}) {
  const grid = "grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-[18px] text-base sm:px-7 md:grid-cols-[180px_1fr_200px_130px]";
  if (row.locked) {
    return (
      <li className={cn(grid, "text-muted-foreground")}>
        <div>
          <p className="flex items-center gap-1.5 text-lg font-bold">
            Test {row.label} <Lock className="h-4 w-4" aria-hidden="true" />
          </p>
          <p className="mt-0.5 text-sm">Members only</p>
        </div>
        <p className="hidden md:block">Locked</p>
        <span className="hidden md:block" />
        <span />
      </li>
    );
  }

  const href = `/tcf/exam?skill=${skill}&test=${row.label}`;
  const note =
    status === "in_progress" && saved?.savedAt
      ? `Saved ${shortDate(new Date(saved.savedAt))}`
      : row.examRuns > 0
        ? `Best of ${row.examRuns} ${row.examRuns === 1 ? "run" : "runs"}`
        : "";

  return (
    <li className={grid}>
      <div>
        <p className="text-lg font-bold">Test {row.label}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{row.totalCount} questions</p>
      </div>
      <div className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">
        {status === "in_progress" && saved ? (
          <div className="flex items-center gap-3 font-semibold text-warning">
            <div className="h-1.5 w-full max-w-[160px] overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-warning"
                style={{ width: `${Math.round((saved.answered / Math.max(row.totalCount, 1)) * 100)}%` }}
              />
            </div>
            <span className="whitespace-nowrap">
              {saved.answered} / {row.totalCount} answered
            </span>
          </div>
        ) : row.lastExam ? (
          <p className="font-bold text-success">
            Score {row.lastExam.score} / {row.lastExam.total} · {shortDate(new Date(row.lastExam.answeredAt))}
          </p>
        ) : (
          <p className="text-muted-foreground">Not started</p>
        )}
      </div>
      <p className="hidden text-muted-foreground md:block">{note}</p>
      <div className="col-start-2 row-start-1 text-right md:col-start-auto md:row-start-auto">
        <Button
          asChild
          variant={status === "in_progress" ? "default" : status === "completed" ? "outline" : "strong"}
        >
          <Link href={href}>{status === "in_progress" ? "Continue" : status === "completed" ? "Retake" : "Start"}</Link>
        </Button>
      </div>
    </li>
  );
}
