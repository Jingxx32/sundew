import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { TcfLevel, TcfLevelProgress, TcfLevelSummary } from "@/lib/actions/tcf";
import { Button } from "@/components/ui/button";
import { LEVEL_LABELS } from "@/lib/tcf/display";
import { HomeCard } from "./home-card";
import { LevelResetButton } from "./level-reset-button";

/** Quick start plus the six levels; each level cell opens that level's drill. */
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
    <HomeCard title={<>Question bank <span className="font-medium text-subtle-foreground">·</span> Train by level</>}>
      <div className="grid flex-1 border-t border-border sm:grid-cols-[250px_1fr]">
        <div className="flex items-end bg-gradient-to-br from-level-a1 to-level-b1 p-6">
          <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
            <h3 className="text-xl font-bold">Quick start</h3>
            <p className="mb-3.5 mt-1 text-sm leading-normal text-muted-foreground">
              Picks up where you left off, new questions first.
            </p>
            {startLevel ? (
              <Button asChild size="lg">
                <Link href={`/tcf/drill?skill=${skill}&level=${startLevel}`}>
                  {lastLevel ? `Continue ${lastLevel}` : `Start ${startLevel}`}
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <p className="text-[15px] text-muted-foreground">No questions available yet.</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:border-l sm:border-t-0 md:grid-cols-3 lg:grid-cols-6">
          {summaries.map((s) => {
            const answered = progressByLevel.get(s.level)?.answered ?? 0;
            const empty = s.total === 0;
            const body = (
              <>
                <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em]">{s.level}</p>
                <p className="mt-1 text-sm text-muted-foreground">{LEVEL_LABELS[s.level]}</p>
                <p className="mt-3.5 text-[15px] tabular-nums text-muted-foreground">
                  {empty ? (
                    "No questions yet"
                  ) : (
                    <>
                      <b className="font-bold text-foreground">{answered}</b> / {s.total}
                    </>
                  )}
                </p>
                {!empty && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((answered / s.total) * 100)}%` }} />
                  </div>
                )}
                {sampleOnly && !empty && (
                  <p className="mt-2 text-[13px] text-subtle-foreground">
                    {s.total} sample · {allByLevel[s.level]} for members
                  </p>
                )}
              </>
            );
            return (
              <div key={s.level} className="relative bg-surface">
                {empty ? (
                  <div className="h-full px-6 py-[22px] opacity-50">{body}</div>
                ) : (
                  <Link
                    href={`/tcf/drill?skill=${skill}&level=${s.level}`}
                    className="block h-full px-6 py-[22px] transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
                  >
                    {body}
                  </Link>
                )}
                {!empty && (
                  <LevelResetButton skill={skill} level={s.level} answered={answered} className="absolute right-5 top-[22px]" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </HomeCard>
  );
}
