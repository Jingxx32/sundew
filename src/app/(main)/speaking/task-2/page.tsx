export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowUpRight, ChevronLeft } from "lucide-react";
import { listSimulations } from "@/lib/actions/speaking-simulation";
import { getBankTask2ForSimulation } from "@/lib/actions/tcf-speaking";
import { simulationEnabled } from "@/lib/speaking/operations";
import { SCENARIO } from "@/lib/speaking/scenario";
import { formatMonth } from "@/lib/tcf-writing/constants";
import { Button } from "@/components/ui/button";
import { RandomTask2Button, StartPractice } from "../_components/start-practice";
import { pageGate } from "@/lib/access/page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Task 2 simulation" };

export default async function TaskTwoPage({
  searchParams,
}: {
  searchParams: Promise<{ task?: string }>;
}) {
  const locked = await pageGate("ai");
  if (locked) return locked;

  const [{ task: taskParam }, history] = await Promise.all([searchParams, listSimulations()]);
  const bankTask = taskParam ? await getBankTask2ForSimulation(taskParam) : null;
  const enabled = simulationEnabled();

  const title = bankTask ? bankTask.title : SCENARIO.title;
  const instruction = bankTask
    ? `${bankTask.promptFr} C’est vous qui commencez et dirigez la conversation.`
    : SCENARIO.instruction;

  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/speaking"
        className="inline-flex items-center gap-1 rounded text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Speaking
      </Link>
      <p className="mt-6 text-xs font-semibold uppercase tracking-widest text-accent">TCF Canada · Task 2 practice</p>
      <h1 className="mt-2 text-3xl font-bold tracking-[-0.025em]">Lead an information seeking conversation</h1>
      <p className="mt-3 text-muted-foreground">
        Prepare for 2 minutes, then ask questions for approximately 3 minutes 30 seconds. The partner responds aloud. This is practice, not an official TCF assessment; provider waiting time is excluded from the practice timer.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <RandomTask2Button currentTaskId={bankTask?.id} />
        <Button asChild variant="soft" size="sm">
          <Link href="/speaking/bank?tab=t2">
            Browse Tâche 2 bank
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
        {bankTask && (
          <Link href="/speaking/task-2" className="ml-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Reset to default scenario
          </Link>
        )}
      </div>

      <section className="mt-4 rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          {bankTask && (
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              OPAL · {bankTask.timesSeen}× · {formatMonth(bankTask.lastSeen)}
            </span>
          )}
        </div>
        <p lang="fr" className="mt-3 leading-7">{instruction}</p>
        {bankTask?.translationEn && (
          <p className="mt-2.5 rounded-xl bg-surface-muted/70 px-3.5 py-2.5 text-sm leading-relaxed text-muted-foreground">
            {bankTask.translationEn}
          </p>
        )}
        <p className="mt-5 text-sm text-muted-foreground">
          Your recordings and transcript are private. Speech and AI providers process your turns. Recordings expire after 30 days; saved transcript and feedback remain until you delete this practice session.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Allow microphone access when prompted. A working microphone and audio playback are needed for the full voice experience.
        </p>
        <div className="mt-6"><StartPractice enabled={enabled} bankTaskId={bankTask?.id} /></div>
      </section>
      <section className="mt-10" aria-labelledby="history-heading">
        <h2 id="history-heading" className="text-xl font-semibold">Recent Task 2 practice</h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No sessions yet.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {history.map((item) => (
              <li key={item.id}>
                <Link
                  className="block rounded-xl border border-border bg-surface px-4 py-3 shadow-card transition-colors hover:border-accent/40 hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  href={`/speaking/sessions/${item.id}`}
                >
                  <span className="font-medium">{item.title.title}</span>
                  <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                    {item.startedAt.toLocaleDateString("en-CA")} · {item.phase}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
