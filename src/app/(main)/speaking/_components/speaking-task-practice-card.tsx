import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SpeakingHome } from "@/lib/actions/tcf-speaking";
import { HomeCard } from "../../_components/home-card";

const TILE =
  "block bg-surface px-6 py-[22px] transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50";

const BANK_TILES = {
  2: { line: "Interaction · 2 min prep + 3:30", hint: "You ask the questions", href: "/speaking/bank?tab=t2" },
  3: { line: "Point de vue · 4:30", hint: "Defend an opinion, no prep", href: "/speaking/bank?tab=t3" },
} as const;

/** Quick start plus the three Tâches; Tâche 2 and 3 open the bank, Tâche 1 opens its lab prompt. */
export function SpeakingTaskPracticeCard({
  taches,
  tache1PromptId,
  quickStartTaskId,
  canSimulate,
}: {
  taches: SpeakingHome["taches"];
  tache1PromptId: string | null;
  quickStartTaskId: string | null;
  canSimulate: boolean;
}) {
  const simulate = canSimulate && quickStartTaskId;
  const start = simulate
    ? {
        body: "A random Tâche 2 prompt you haven't practised, as a timed simulation.",
        href: `/speaking/task-2?task=${quickStartTaskId}`,
        label: "Simulate Tâche 2",
      }
    : { body: "Pick a Tâche 2 prompt from past exams and rehearse it.", href: "/speaking/bank?tab=t2", label: "Browse Tâche 2" };

  const tache1 = (
    <>
      <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em]">Tâche 1</p>
      <p className="mt-2 text-sm font-semibold text-foreground">Entretien dirigé · ~2 min</p>
      {tache1PromptId && (
        <p className="mt-3.5 inline-flex items-center gap-1 text-[15px] font-semibold text-accent">
          Pronunciation lab
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </p>
      )}
      <p className="mt-2 text-[13px] text-muted-foreground">Questions about yourself, no prep</p>
    </>
  );

  return (
    <HomeCard title={<>Task practice <span className="font-medium text-subtle-foreground">·</span> Train by task</>}>
      <div className="grid flex-1 border-t border-border sm:grid-cols-[300px_1fr]">
        <div className="flex items-end bg-gradient-to-br from-level-a1 to-level-b1 p-6">
          <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
            <h3 className="text-xl font-bold">Quick start</h3>
            <p className="mb-3.5 mt-1 text-sm leading-normal text-muted-foreground">{start.body}</p>
            <Button asChild size="lg">
              <Link href={start.href}>
                {start.label}
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-px border-t border-border bg-border sm:border-l sm:border-t-0 md:grid-cols-3">
          {tache1PromptId ? (
            <Link href={`/speaking/${tache1PromptId}/script`} className={TILE}>
              {tache1}
            </Link>
          ) : (
            <div className="bg-surface px-6 py-[22px]">{tache1}</div>
          )}

          {taches.map(({ tache, total, practiced }) => {
            const tile = BANK_TILES[tache];
            return (
              <Link key={tache} href={tile.href} className={TILE}>
                <p className="text-[28px] font-extrabold leading-none tracking-[-0.02em]">Tâche {tache}</p>
                <p className="mt-2 text-sm font-semibold text-foreground">{tile.line}</p>
                {total > 0 && (
                  <>
                    <p className="mt-3.5 text-[15px] tabular-nums text-muted-foreground">
                      <b className="font-bold text-foreground">{practiced}</b> / {total}
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((practiced / total) * 100)}%` }} />
                    </div>
                  </>
                )}
                <p className="mt-2 text-[13px] text-muted-foreground">{tile.hint}</p>
              </Link>
            );
          })}
        </div>
      </div>
    </HomeCard>
  );
}
