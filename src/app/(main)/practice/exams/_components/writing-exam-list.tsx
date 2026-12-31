"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, Lock } from "lucide-react";
import { useAccountId } from "@/components/account-session";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import type { listWritingSets } from "@/lib/actions/tcf-writing";
import { formatMonth } from "@/lib/tcf-writing/constants";
import { draftKey, peekDrafts } from "@/lib/tcf-writing/drafts";
import { cn } from "@/lib/utils";
import { StartExamButton } from "./start-exam-button";

export type WritingExamRow = Awaited<ReturnType<typeof listWritingSets>>[number];

type Filter = "all" | "in_progress" | "not_started" | "completed";
type Status = Exclude<Filter, "all">;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "in_progress", label: "In progress" },
  { value: "not_started", label: "Not started" },
  { value: "completed", label: "Completed" },
];

/** A handed-in run counts as completed while it is graded, and if grading failed. */
const statusOf = (row: WritingExamRow): Status =>
  !row.latest ? "not_started" : row.latest.status === "in_progress" ? "in_progress" : "completed";

/** Drafts live in this browser, so "k / 3 tasks written" is read after mount. */
export function WritingExamList({ rows }: { rows: WritingExamRow[] }) {
  const owner = useAccountId();
  const [filter, setFilter] = useState<Filter>("all");
  const [written, setWritten] = useState<Record<string, number>>({});

  useEffect(() => {
    const found: Record<string, number> = {};
    for (const row of rows) {
      if (row.latest?.status !== "in_progress") continue;
      try {
        const drafts = peekDrafts(window.localStorage.getItem(draftKey(owner, row.latest.attemptId)));
        if (drafts) found[row.id] = drafts.written;
      } catch {}
    }
    const frame = window.requestAnimationFrame(() => setWritten(found));
    return () => window.cancelAnimationFrame(frame);
  }, [owner, rows]);

  const counts: Record<Filter, number> = { all: rows.length, in_progress: 0, not_started: 0, completed: 0 };
  for (const row of rows) counts[statusOf(row)] += 1;
  const completed = rows.filter((row) => row.latest?.status === "done").length;
  const best = rows
    .flatMap((row) => (row.best ? [row.best] : []))
    .sort((a, b) => b.score - a.score)[0];
  const visible = rows.filter((row) => filter === "all" || statusOf(row) === filter);

  const months = [...new Set(rows.map((row) => row.month))];
  const groups = months
    .map((month) => ({
      month,
      all: rows.filter((row) => row.month === month),
      shown: visible.filter((row) => row.month === month),
    }))
    .filter((group) => group.shown.length > 0);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <Link href="/practice" className="flex w-fit items-center gap-1 text-[15px] text-muted-foreground hover:text-foreground">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Writing
          </Link>
          <h1 className="mt-2 text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Mock exams</h1>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:gap-3.5">
          <HeaderStat label="Completed">
            {completed} <small className="text-lg font-bold tracking-normal text-muted-foreground">/ {rows.length}</small>
          </HeaderStat>
          <HeaderStat label="Best result">{best?.nclc ? `NCLC ${best.nclc}` : "—"}</HeaderStat>
        </div>
      </div>

      <div className="mb-4 mt-8 flex flex-wrap gap-2" role="group" aria-label="Filter sets">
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
          {rows.length === 0 ? "No sets available yet." : "No sets match this filter."}
        </p>
      )}

      {/* Older months start folded; a started or finished set, or a filter, keeps its month open. */}
      {groups.map((group) => (
        <details
          key={`${filter}:${group.month}`}
          open={filter !== "all" || group.month === months[0] || group.all.some((row) => row.latest)}
          className="group/month mt-4 overflow-hidden rounded-[24px] border border-border bg-surface"
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 sm:px-7 sm:py-5 [&::-webkit-details-marker]:hidden">
            <h2 className="text-xl font-bold">{formatMonth(group.month)}</h2>
            <span className="ml-auto text-[15px] tabular-nums text-muted-foreground">
              Completed {group.all.filter((row) => row.latest?.status === "done").length} / {group.all.length}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/month:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {group.shown.map((row) => (
              <ExamRowItem key={row.id} row={row} written={written[row.id]} />
            ))}
          </ul>
        </details>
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

function RowStatus({ row, written }: { row: WritingExamRow; written: number | undefined }) {
  const latest = row.latest;
  if (!latest) return <p className="text-muted-foreground">Not started</p>;
  switch (latest.status) {
    case "in_progress":
      return written === undefined ? (
        <p className="font-semibold text-warning">In progress</p>
      ) : (
        <div className="flex items-center gap-3 font-semibold text-warning">
          <div className="h-1.5 w-full max-w-[160px] overflow-hidden rounded-full bg-surface-muted">
            <div className="h-full rounded-full bg-warning" style={{ width: `${Math.round((written / 3) * 100)}%` }} />
          </div>
          <span className="whitespace-nowrap">{written} / 3 tasks written</span>
        </div>
      );
    case "grading":
    case "scoring":
      return <p className="font-semibold text-muted-foreground">Grading…</p>;
    case "failed":
      return <p className="font-semibold text-danger">Grading failed</p>;
    case "done":
      return latest.score === null ? (
        <p className="text-muted-foreground">Not graded</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Chip variant="success" className="text-[13px] font-semibold">Completed</Chip>
          <Chip variant="accent" className="text-[13px] font-semibold">
            {latest.nclc ? `NCLC ${latest.nclc}` : "Below NCLC 4"}
          </Chip>
        </div>
      );
  }
}

function ExamRowItem({ row, written }: { row: WritingExamRow; written: number | undefined }) {
  const grid = "grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-[18px] text-base sm:px-7 md:grid-cols-[180px_1fr_130px]";
  if (row.locked) {
    return (
      <li className={cn(grid, "text-muted-foreground")}>
        <div>
          <p className="flex items-center gap-1.5 text-lg font-bold">
            Set {row.number} <Lock className="h-4 w-4" aria-hidden="true" />
          </p>
          <p className="mt-0.5 text-sm">Members only</p>
        </div>
        <p className="hidden md:block">Locked</p>
        <span />
      </li>
    );
  }

  const status = statusOf(row);
  return (
    <li className={grid}>
      <div>
        <p className="text-lg font-bold">Set {row.number}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">3 tasks · 60 min</p>
      </div>
      <div className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">
        <RowStatus row={row} written={written} />
      </div>
      <div className="col-start-2 row-start-1 text-right md:col-start-auto md:row-start-auto">
        {status === "not_started" ? (
          <StartExamButton setId={row.id} />
        ) : status === "in_progress" ? (
          <Button asChild>
            <Link href={`/tcf/writing/exam?attempt=${row.latest!.attemptId}`}>Continue</Link>
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link href={`/practice/exams/${row.latest!.attemptId}`}>View result</Link>
          </Button>
        )}
      </div>
    </li>
  );
}
