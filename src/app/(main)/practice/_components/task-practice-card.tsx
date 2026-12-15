import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TACHE_RULES, type Tache } from "@/lib/tcf-writing/constants";
import { HomeCard } from "../../_components/home-card";

/** Quick start plus the three Tâches; each tile opens that Tâche's task bank. */
export function TaskPracticeCard({
  taches,
  quickStart,
  hasHistory,
}: {
  taches: Array<{ tache: Tache; total: number; done: number }>;
  quickStart: { tache: Tache; taskId: string } | null;
  hasHistory: boolean;
}) {
  const start = quickStart
    ? {
        href: `/tcf/writing/bank?tache=${quickStart.tache}&q=${quickStart.taskId}`,
        label: hasHistory ? `Continue Tâche ${quickStart.tache}` : `Start Tâche ${quickStart.tache}`,
      }
    : { href: "/tcf/writing/bank?tache=1", label: "Start Tâche 1" };

  return (
    <HomeCard title={<>Task practice <span className="font-medium text-subtle-foreground">·</span> Train by task</>}>
      <div className="grid flex-1 border-t border-border sm:grid-cols-[250px_1fr]">
        <div className="flex items-end bg-gradient-to-br from-level-a1 to-level-b1 p-6">
          <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
            <h3 className="text-xl font-bold">Quick start</h3>
            <p className="mb-3.5 mt-1 text-sm leading-normal text-muted-foreground">
              Picks up where you left off, new tasks first.
            </p>
            <Button asChild size="lg">
              <Link href={start.href}>
                {start.label}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-px border-t border-border bg-border sm:border-l sm:border-t-0 md:grid-cols-3">
          {taches.map(({ tache, total, done }) => {
            const rules = TACHE_RULES[tache];
            return (
              <Link
                key={tache}
                href={`/tcf/writing/bank?tache=${tache}`}
                className="block bg-surface px-6 py-[22px] transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
              >
                <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em]">Tâche {tache}</p>
                <p className="mt-2 text-sm font-semibold text-foreground">
                  {rules.kind} · {rules.minWords}–{rules.maxWords} words
                </p>
                <p className="mt-3.5 text-[15px] tabular-nums text-muted-foreground">
                  <b className="font-bold text-foreground">{done}</b> / {total}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
                </div>
                <p className="mt-2 text-[13px] text-subtle-foreground">{rules.hint}</p>
              </Link>
            );
          })}
        </div>
      </div>
    </HomeCard>
  );
}
