export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { listPromptsWithStats } from "@/lib/actions/speaking";
import { getSpeakingBankSummary } from "@/lib/actions/tcf-speaking";
import { Button } from "@/components/ui/button";
import { HomeCard } from "../_components/home-card";
import { PromptList } from "./_components/prompt-list";
import { pageGate } from "@/lib/access/page-gate";
import { requirePageUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { MembersOnlyNote } from "@/components/members-only-note";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Speaking" };

export default async function SpeakingPage() {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const [prompts, user, bankSummary] = await Promise.all([
    listPromptsWithStats(),
    requirePageUser(),
    getSpeakingBankSummary(),
  ]);
  const aiLocked = canUse(user.access, "ai") !== true;
  const totalBankPrompts = bankSummary.tache2Count + bankSummary.tache3Count;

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
        <div className="grid gap-5 lg:grid-cols-3">
          <HomeCard title="Question bank" href="/speaking/bank" actionLabel="Browse speaking bank">
            <div className="flex flex-1 flex-col px-6 pb-6 sm:px-7 sm:pb-7">
              <span className="self-start rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                {bankSummary.scope === "sample" ? "2 free sets" : "OPAL · 2024–2026"}
              </span>
              <h3 className="mt-4 text-lg font-bold tracking-[-0.015em]">
                Past exam prompts by scenario
              </h3>
              <p className="mt-1.5 flex-1 text-[15px] leading-relaxed text-muted-foreground">
                Browse deduplicated Tâche 2 and Tâche 3 prompts by topic, frequency, or monthly exam set, with English translations.
              </p>

              <div className="mt-5 grid grid-cols-3 gap-2.5">
                {[
                  ["Tâche 2", String(bankSummary.tache2Count)],
                  ["Tâche 3", String(bankSummary.tache3Count)],
                  ["Sets", String(bankSummary.setCount)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-[14px] bg-surface-muted px-3 py-2.5">
                    <div className="text-lg font-bold tabular-nums">{value}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>

              <Button asChild size="lg" className="mt-6 self-start">
                <Link href="/speaking/bank">
                  Browse {totalBankPrompts > 0 ? `${totalBankPrompts} prompts` : "bank"}
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </HomeCard>

          <HomeCard title="Exam simulation" href="/speaking/task-2" actionLabel="Open Task 2 practice">
            <div className="flex flex-1 flex-col px-6 pb-6 sm:px-7 sm:pb-7">
              <span className="self-start rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                Private voice pilot
              </span>
              <h3 className="mt-4 text-lg font-bold tracking-[-0.015em]">
                Tâche 2 · Obtain information through conversation
              </h3>
              <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
                You lead the exchange with questions. The AI stays in character, answers naturally,
                and saves feedback until the simulation ends.
              </p>

              <div className="mt-5 grid grid-cols-3 gap-3">
                {[
                  ["Prepare", "2:00"],
                  ["Exchange", "3:30"],
                  ["Review", "After"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-[14px] bg-surface-muted px-4 py-3">
                    <div className="text-lg font-bold tabular-nums">{value}</div>
                    <div className="mt-0.5 text-sm text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>

              <Button asChild size="lg" className="mt-6 self-start">
                <Link href="/speaking/task-2">
                  Open Task 2 practice
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              {aiLocked && <MembersOnlyNote feature="ai" className="mt-3" />}
            </div>
          </HomeCard>

          <HomeCard title="Pronunciation lab" href="#pronunciation-lab" actionIcon={ArrowDown} actionLabel="Choose a prompt">
            <div className="flex flex-1 flex-col px-6 pb-6 sm:px-7 sm:pb-7">
              <h3 className="text-lg font-bold tracking-[-0.015em]">Build a clear, confident delivery</h3>
              <p className="mt-1.5 flex-1 text-[15px] leading-relaxed text-muted-foreground">
                {aiLocked
                  ? "Write or use a sample script, record it sentence by sentence, and play each line back. Pronunciation scoring is for members."
                  : "Generate a personal reference script, record it sentence by sentence, and inspect Azure pronunciation feedback down to individual words."}
              </p>
              <Button asChild variant="soft" size="lg" className="mt-6 self-start">
                <Link href="#pronunciation-lab">
                  Choose a prompt
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </HomeCard>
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
