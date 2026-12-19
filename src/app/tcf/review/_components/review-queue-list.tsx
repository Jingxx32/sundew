"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ListFilter } from "lucide-react";
import type { TcfLevel } from "@/lib/actions/tcf";
import { SKILL_LABELS } from "@/lib/tcf/display";
import { cn } from "@/lib/utils";
import { LevelBadge } from "../../_components/level-badge";

export type ReviewQueueEntry = {
  id: string;
  href: string;
  level: TcfLevel;
  skill: "listening" | "reading";
  testLabel: string;
  orderIndex: number;
  reason: "wrong" | "uncertain" | null;
  dateLabel: string | null;
};

/**
 * The retry queue: collapsible single-row bar on phones so the question itself appears above the fold,
 * and a permanent sidebar list on desktop (`lg+`).
 */
export function ReviewQueueList({
  items,
  selectedId,
}: {
  items: ReviewQueueEntry[];
  selectedId: string;
}) {
  const [open, setOpen] = useState(false);
  const currentIndex = items.findIndex((item) => item.id === selectedId);
  const current = currentIndex >= 0 ? items[currentIndex] : items[0];

  return (
    <aside className="space-y-2 lg:sticky lg:top-[calc(var(--site-header-height)+1.5rem)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-border bg-surface px-4 py-3 text-left shadow-card transition-colors active:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 lg:hidden"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <ListFilter className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <span className="truncate text-sm font-semibold tabular-nums text-foreground">
            Queue · {currentIndex >= 0 ? `${currentIndex + 1} / ${items.length}` : `${items.length}`}
            {current && (
              <span className="ml-1.5 font-normal text-muted-foreground">
                · {current.level} · Q{current.orderIndex}
              </span>
            )}
          </span>
        </span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      <p className="hidden font-mono text-xs tabular-nums text-muted-foreground lg:block">{items.length} to retry</p>

      <div
        className={cn(
          "space-y-2 overscroll-contain lg:block lg:max-h-[calc(100dvh-var(--site-header-height)-5rem)] lg:overflow-y-auto lg:pr-1",
          open ? "max-h-[45dvh] overflow-y-auto rounded-[16px] border border-border bg-surface p-2 shadow-card lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none" : "hidden",
        )}
      >
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            aria-current={item.id === selectedId ? "page" : undefined}
            onClick={() => setOpen(false)}
            className={cn(
              "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              item.id === selectedId
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface hover:bg-surface-muted",
            )}
          >
            <LevelBadge level={item.level} className="shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {SKILL_LABELS[item.skill]} · Test {item.testLabel} · Q{item.orderIndex}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-semibold",
                    item.reason === "wrong"
                      ? "bg-danger-soft text-danger"
                      : item.reason === "uncertain"
                        ? "bg-warning-soft text-warning"
                        : "bg-surface-muted text-muted-foreground",
                  )}
                >
                  {item.reason === "wrong" ? "Wrong" : item.reason === "uncertain" ? "Uncertain" : "Scheduled"}
                </span>
                {item.dateLabel && <span>{item.dateLabel}</span>}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </aside>
  );
}
