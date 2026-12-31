export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronLeft, Minus } from "lucide-react";
import type { Metadata } from "next";
import { pageGate } from "@/lib/access/page-gate";
import { getStudyGoal } from "@/lib/actions/settings";
import { getChatPractice } from "@/lib/actions/tcf-speaking";
import { PRACTICE_GOALS } from "@/lib/tcf-speaking/practice";
import { frenchSpacing } from "@/lib/text";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Practice with Claude" };

const SECTION = "rounded-[20px] border border-border bg-surface p-5 shadow-card sm:p-6";
const SECTION_TITLE = "text-[17px] font-semibold tracking-[-0.015em]";

/** What Claude saved of one untimed speaking practice. Read-only. */
export default async function ChatPracticePage({ params }: { params: Promise<{ sessionId: string }> }) {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const { sessionId } = await params;
  const [practice, { timeZone }] = await Promise.all([getChatPractice(sessionId), getStudyGoal()]);
  if (!practice) notFound();

  const { practisedAt, promptFr, translationEn, report } = practice;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, month: "long", day: "numeric" }).format(practisedAt);

  return (
    <div className="mx-auto max-w-3xl px-5 py-6 sm:px-10 sm:py-10">
      <Link
        href="/speaking"
        className="inline-flex items-center gap-1 rounded text-[15px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Speaking
      </Link>
      <h1 className="mt-2.5 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] sm:text-[34px]">Practice with Claude</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        Tâche {report.tache} · {day}
      </p>

      <div className="mt-6 space-y-4">
        {promptFr && (
          <section className={SECTION} aria-label="Prompt">
            <p lang="fr" className="text-[17px] leading-relaxed">{frenchSpacing(promptFr)}</p>
            {translationEn && <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{translationEn}</p>}
          </section>
        )}

        <section className={SECTION}>
          <h2 className={SECTION_TITLE}>Goals</h2>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {PRACTICE_GOALS[report.tache].map(({ code, label }) => {
              const met = report.met.includes(code);
              const Icon = met ? Check : Minus;
              return (
                <li key={code} className={cn("flex items-center gap-2 text-[15px]", !met && "text-muted-foreground")}>
                  <Icon className={cn("h-4 w-4 shrink-0", met && "text-accent")} aria-hidden="true" />
                  {label}
                  <span className="sr-only">{met ? "(met)" : "(not met)"}</span>
                </li>
              );
            })}
          </ul>
        </section>

        {report.corrections.length > 0 && (
          <section className={SECTION}>
            <h2 className={SECTION_TITLE}>Corrections</h2>
            <ul className="mt-3 divide-y divide-border">
              {report.corrections.map(({ said, better, why }, index) => (
                <li key={index} className="py-4 first:pt-0 last:pb-0">
                  <dl className="grid gap-x-4 gap-y-1.5 text-[15px] leading-relaxed sm:grid-cols-[5rem_1fr]">
                    <dt className="text-sm text-muted-foreground">You said</dt>
                    <dd lang="fr">{frenchSpacing(said)}</dd>
                    <dt className="text-sm text-muted-foreground">Better</dt>
                    <dd lang="fr" className="font-semibold">{frenchSpacing(better)}</dd>
                    <dt className="text-sm text-muted-foreground">Why</dt>
                    <dd>{why}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={SECTION}>
          <h2 className={SECTION_TITLE}>Next time</h2>
          <p className="mt-2 text-[15px] leading-relaxed">{report.nextFocus}</p>
        </section>
      </div>
    </div>
  );
}
