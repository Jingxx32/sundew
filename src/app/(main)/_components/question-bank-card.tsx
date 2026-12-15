import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { TcfLevel, TcfLevelProgress, TcfLevelSummary } from "@/lib/actions/tcf";
import { levelBadgeStyle } from "@/lib/tcf/display";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { HomeCard } from "./home-card";
import { LevelResetButton } from "./level-reset-button";

/** Quick start in the header plus the six CEFR levels; each level tile opens that level's drill. */
export function QuestionBankCard({
  skill,
  summaries,
  progressByLevel,
  allByLevel,
  lastLevel,
  sampleOnly,
}: {
  skill: "listening" | "reading";
  summaries: TcfLevelSummary[];
  progressByLevel: Map<TcfLevel, TcfLevelProgress>;
  /** Every test's questions per level, for a guest's "for members" hint. */
  allByLevel: Record<TcfLevel, number>;
  lastLevel: TcfLevel | null;
  sampleOnly: boolean;
}) {
  const firstLevel = summaries.find((s) => s.total > 0)?.level ?? null;
  const startLevel = lastLevel ?? firstLevel;

  return (
    <HomeCard
      title={
        <>
          Question bank <span className="font-medium text-subtle-foreground">·</span> Train by level
        </>
      }
      subtitle="Picks up where you left off, new questions first."
      action={
        startLevel ? (
          <Button asChild size="lg">
            <Link href={`/tcf/drill?skill=${skill}&level=${startLevel}`}>
              {lastLevel ? `Continue ${lastLevel}` : `Start ${startLevel}`}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">No questions available yet.</p>
        )
      }
    >
      <div className="grid grid-cols-2 gap-3 px-6 pb-6 sm:grid-cols-3 sm:px-7 sm:pb-7 lg:grid-cols-6">
        {summaries.map((s) => {
          const answered = progressByLevel.get(s.level)?.answered ?? 0;
          const empty = s.total === 0;
          const pct = empty ? 0 : Math.round((answered / s.total) * 100);
          const isLast = !empty && s.level === lastLevel;
          const complete = !empty && answered >= s.total;

          const body = (
            <>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex h-7 items-center rounded-lg px-2.5 text-[13px] font-extrabold tracking-[0.01em]"
                  style={levelBadgeStyle(s.level)}
                >
                  {s.level}
                </span>
                {!empty && answered === 0 && (
                  <ArrowUpRight
                    className="h-4 w-4 text-subtle-foreground/70 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className="mt-5">
                {empty ? (
                  <p className="text-[13px] text-muted-foreground">No questions yet</p>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="tabular-nums leading-none">
                        <span className="text-[22px] font-extrabold tracking-[-0.03em] text-foreground">{answered}</span>
                        <span className="ml-1 text-[13px] font-medium text-subtle-foreground">/ {s.total}</span>
                      </p>
                      {answered > 0 && (
                        <span
                          className={cn(
                            "text-xs font-semibold tabular-nums",
                            complete ? "text-success" : "text-primary",
                          )}
                        >
                          {pct}%
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          complete ? "bg-success" : "bg-primary",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {sampleOnly && (
                      <p className="mt-2 text-xs leading-snug text-muted-foreground">
                        {s.total} sample · {allByLevel[s.level]} member
                      </p>
                    )}
                  </>
                )}
              </div>
            </>
          );

          return (
            <div key={s.level} className="relative">
              {empty ? (
                <div className="flex h-full flex-col justify-between rounded-[18px] bg-surface-muted/70 p-4 opacity-55 sm:p-[18px]">
                  {body}
                </div>
              ) : (
                <Link
                  href={`/tcf/drill?skill=${skill}&level=${s.level}`}
                  className={cn(
                    "group flex h-full flex-col justify-between rounded-[18px] p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:p-[18px]",
                    isLast
                      ? "bg-surface-blue ring-1 ring-inset ring-primary/20 hover:ring-primary/40"
                      : "bg-surface-muted hover:bg-surface-blue",
                  )}
                >
                  {body}
                </Link>
              )}
              {!empty && (
                <LevelResetButton
                  skill={skill}
                  level={s.level}
                  answered={answered}
                  className="absolute right-3.5 top-4 flex h-7 items-center sm:right-4 sm:top-[18px]"
                />
              )}
            </div>
          );
        })}
      </div>
    </HomeCard>
  );
}
