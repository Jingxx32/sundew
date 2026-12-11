import Link from "next/link";
import { ChevronRight, Mic } from "lucide-react";
import type { PromptWithStats } from "@/lib/actions/speaking";
import { HomeCard } from "../../_components/home-card";

const TASK_LABELS: Record<number, { title: string; hint: string }> = {
  1: { title: "Tâche 1 · Entretien dirigé", hint: "Questions about yourself · ~2 min · no prep" },
  2: {
    title: "Tâche 2 · Interaction",
    hint: "You ask the questions · 3 min 30 exchange · 2 min prep",
  },
  3: { title: "Tâche 3 · Point de vue", hint: "Defend an opinion · 4 min 30 · no prep" },
};

export function PromptList({ prompts }: { prompts: PromptWithStats[] }) {
  const byTask = [1, 2, 3].map((task) => ({
    task,
    items: prompts.filter((p) => p.task === task),
  }));

  if (prompts.length === 0) {
    return (
      <div className="rounded-[24px] border border-border bg-surface p-8 text-center text-sm text-muted-foreground shadow-card">
        No prompts yet. Add entries to <code className="font-mono">data/tcf-speaking.json</code> and
        run <code className="font-mono">npx tsx scripts/import-tcf-speaking.ts</code>.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {byTask.map(({ task, items }) =>
        items.length === 0 ? null : (
          <HomeCard
            key={task}
            title={TASK_LABELS[task].title}
            subtitle={TASK_LABELS[task].hint}
          >
            <ul className="divide-y divide-border border-t border-border">
              {items.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/speaking/${p.id}/script`}
                    className="group flex items-center gap-4 px-6 py-4 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 sm:px-7"
                  >
                    <span className="flex-1 text-[15px] leading-snug text-foreground transition-colors group-hover:text-accent">
                      {p.prompt}
                    </span>
                    <span className="flex shrink-0 items-center gap-2.5 text-xs text-muted-foreground">
                      {p.sessionCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 font-medium tabular-nums">
                          <Mic className="h-3 w-3" aria-hidden="true" />
                          {p.sessionCount}
                        </span>
                      )}
                      {p.bestScore !== null && (
                        <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 font-mono font-semibold tabular-nums text-accent">
                          {p.bestScore}
                        </span>
                      )}
                      <span className="sr-only">Open script practice</span>
                      <ChevronRight
                        className="h-4 w-4 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </HomeCard>
        ),
      )}
    </div>
  );
}
