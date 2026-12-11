export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowDown, ArrowUpRight, AudioLines, MessagesSquare } from "lucide-react";
import { listPromptsWithStats } from "@/lib/actions/speaking";
import { Button } from "@/components/ui/button";
import { PromptList } from "./_components/prompt-list";
import { pageGate } from "@/lib/access/page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Speaking" };

export default async function SpeakingPage() {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const prompts = await listPromptsWithStats();

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header>
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Speaking</h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          Expression orale · Rehearse the exam interaction, then slow down and refine the parts that need work
        </p>
      </header>

      <section aria-labelledby="speaking-modes" className="mt-9">
        <h2 id="speaking-modes" className="sr-only">
          Practice modes
        </h2>
        <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
          <article className="relative overflow-hidden rounded-[24px] border border-accent/15 bg-surface-blue p-6 shadow-card sm:p-8">
            <div
              className="sundew-organic-shape pointer-events-none absolute -right-16 -top-24 h-56 w-56 bg-accent-soft-strong/70"
              aria-hidden="true"
            />
            <div className="relative flex h-full flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-accent">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface/90 text-accent shadow-2xs">
                    <MessagesSquare className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  Exam simulation
                </span>
                <span className="rounded-full bg-surface/85 px-3 py-1 text-xs font-semibold text-muted-foreground">
                  Private voice pilot
                </span>
              </div>

              <h2 className="mt-6 max-w-lg font-display text-2xl font-bold leading-snug tracking-[-0.025em]">
                Tâche 2 · Obtain information through conversation
              </h2>
              <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
                You lead the exchange with questions. The AI stays in character, answers naturally,
                and saves feedback until the simulation ends.
              </p>

              <div className="mt-6 grid grid-cols-3 overflow-hidden rounded-[16px] border border-accent/10 bg-surface/85">
                {[
                  ["Prepare", "02:00"],
                  ["Exchange", "03:30"],
                  ["Review", "After"],
                ].map(([label, value], index) => (
                  <div
                    key={label}
                    className={`px-3.5 py-3.5 sm:px-4 ${index > 0 ? "border-l border-accent/10" : ""}`}
                  >
                    <div className="font-mono text-base font-semibold tabular-nums text-foreground">{value}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>

              <div className="mt-6 pt-1">
                <Button asChild size="lg">
                  <Link href="/speaking/task-2">
                    Open Task 2 practice
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          </article>

          <article className="flex flex-col rounded-[24px] border border-border bg-surface p-6 shadow-card sm:p-8">
            <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-accent">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <AudioLines className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              Pronunciation lab
            </span>
            <h2 className="mt-6 text-2xl font-bold leading-snug tracking-[-0.02em]">
              Build a clear, confident delivery
            </h2>
            <p className="mt-2.5 flex-1 text-[15px] leading-relaxed text-muted-foreground">
              Generate a personal reference script, record it sentence by sentence, and inspect
              Azure pronunciation feedback down to individual words.
            </p>
            <Button asChild variant="soft" size="lg" className="mt-6 w-full">
              <Link href="#pronunciation-lab">
                Choose a prompt
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </article>
        </div>
      </section>

      <section id="pronunciation-lab" aria-labelledby="pronunciation-heading" className="mt-14 scroll-mt-8">
        <div className="mb-6 max-w-2xl">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-accent">
            Pronunciation lab
          </p>
          <h2 id="pronunciation-heading" className="text-2xl font-bold tracking-[-0.02em]">
            Choose a prompt to rehearse
          </h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">
            This mode uses a reference script. It supports exam preparation, but it does not simulate
            a live examiner.
          </p>
        </div>
        <PromptList prompts={prompts} />
      </section>
    </div>
  );
}
