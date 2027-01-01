import Link from "next/link";
import { Check, ChevronLeft, Minus } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import type { TacheResult } from "@/lib/actions/tcf-speaking";
import type { SegmentAssessment } from "@/lib/speech/merge-segments";
import { PRACTICE_GOALS, type PracticeReview } from "@/lib/tcf-speaking/practice";
import { CRITERIA, levelForMark, levelLabel, markLabel, nclcLabel } from "@/lib/tcf-speaking/rating";
import { frenchSpacing } from "@/lib/text";
import { cn } from "@/lib/utils";
import { PronunciationCheck } from "./pronunciation-check";

const SECTION = "rounded-[20px] border border-border bg-surface p-5 shadow-card sm:p-6";
const SECTION_TITLE = "text-[17px] font-semibold tracking-[-0.015em]";
const TOO_LITTLE = "Not rated: too little was said.";

type Props = {
  kind: "practice" | "exam";
  title: string;
  subtitle: string;
  /** Out of 20; null when there is none. */
  mark: number | null;
  taches: TacheResult[];
  review: PracticeReview;
  /** The practice or exam, to save a recording with it. */
  practiceId: string;
  pronunciation: SegmentAssessment | null;
};

/** What Claude saved of a practice or a mock exam. */
export function PracticeResult({ kind, title, subtitle, mark, taches, review, practiceId, pronunciation }: Props) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-6 sm:px-10 sm:py-10">
      <Link
        href="/speaking"
        className="inline-flex items-center gap-1 rounded text-[15px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Speaking
      </Link>
      <h1 className="mt-2.5 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] sm:text-[34px]">{title}</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">{subtitle}</p>

      <div className="mt-6 space-y-4">
        <section className={SECTION} aria-label="Result">
          {mark === null ? (
            <p className="text-[17px] font-semibold">
              {kind === "exam" ? "No overall mark: all three Tâches must be rated." : TOO_LITTLE}
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
              <p className="text-[56px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
                {mark}
                <span className="text-[22px] font-bold tracking-normal text-muted-foreground"> / 20</span>
              </p>
              <div className="mb-2 flex gap-2">
                <Chip variant="accent" className="px-3 py-1 text-sm font-semibold">{levelLabel(levelForMark(mark))}</Chip>
                {kind === "exam" && (
                  <Chip variant="accent" className="px-3 py-1 text-sm font-semibold">{nclcLabel(mark)}</Chip>
                )}
              </div>
            </div>
          )}
          {taches.some(({ report }) => report.rating) && (
            <p className="mt-3 text-sm text-muted-foreground">
              Estimate from the text of the conversation. Pronunciation and fluency are not part of it.
            </p>
          )}
          {review.summary && <p className="mt-4 text-[15px] leading-relaxed">{review.summary}</p>}
        </section>

        {taches.map((tache) => (
          <TacheSection key={tache.report.tache} {...tache} showMark={kind === "exam"} />
        ))}

        {review.criteria && (
          <section className={SECTION}>
            <h2 className={SECTION_TITLE}>By criterion</h2>
            <dl className="mt-3 divide-y divide-border">
              {CRITERIA.map(({ code, label }) => {
                const { level, comment, quote } = review.criteria![code];
                return (
                  <div key={code} className="grid gap-x-4 gap-y-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr]">
                    <dt className="text-[15px] font-semibold">
                      {label} <span className="font-medium text-muted-foreground">· {levelLabel(level)}</span>
                    </dt>
                    <dd className="text-[15px] leading-relaxed">
                      {comment}
                      <q lang="fr" className="mt-1 block text-muted-foreground [quotes:'«\00a0'_'\00a0»']">{frenchSpacing(quote)}</q>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        )}

        {review.corrections.length > 0 && (
          <section className={SECTION}>
            <h2 className={SECTION_TITLE}>Corrections</h2>
            <ul className="mt-3 divide-y divide-border">
              {review.corrections.map(({ said, better, why }, index) => (
                <li key={index} className="py-4 first:pt-0 last:pb-0">
                  <dl className="grid items-baseline gap-x-4 gap-y-1.5 text-[15px] leading-relaxed sm:grid-cols-[5rem_1fr]">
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
          <h2 className={SECTION_TITLE}>Pronunciation</h2>
          <PronunciationCheck practiceId={practiceId} initial={pronunciation} />
        </section>
      </div>
    </div>
  );
}

function TacheSection({ report, promptFr, translationEn, showMark }: TacheResult & { showMark: boolean }) {
  const { tache, rating, nextFocus, met } = report;
  const goals = PRACTICE_GOALS[tache];
  return (
    <section className={SECTION}>
      <h2 className={SECTION_TITLE}>
        Tâche {tache}
        {showMark && rating && <span className="font-medium tabular-nums text-muted-foreground"> · {markLabel(rating.mark)}</span>}
      </h2>
      {rating ? (
        <p className="mt-2 text-[15px] leading-relaxed">{rating.reason}</p>
      ) : (
        showMark && <p className="mt-2 text-[15px] text-muted-foreground">{TOO_LITTLE}</p>
      )}
      <p className="mt-2 text-[15px] leading-relaxed">
        <span className="font-semibold">Next time:</span> {nextFocus}
      </p>
      {goals.length > 0 && (
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2" aria-label="Goals">
          {goals.map(({ code, label }) => {
            const done = met.includes(code);
            const Icon = done ? Check : Minus;
            return (
              <li key={code} className={cn("flex items-center gap-2 text-[15px]", !done && "text-muted-foreground")}>
                <Icon className={cn("h-4 w-4 shrink-0", done && "text-accent")} aria-hidden="true" />
                {label}
                <span className="sr-only">{done ? "(met)" : "(not met)"}</span>
              </li>
            );
          })}
        </ul>
      )}
      {promptFr && (
        <details className="mt-4 border-t border-border pt-4">
          <summary className="cursor-pointer rounded text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
            Prompt
          </summary>
          <p lang="fr" className="mt-2.5 text-[17px] leading-relaxed">{frenchSpacing(promptFr)}</p>
          {translationEn && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{translationEn}</p>}
        </details>
      )}
    </section>
  );
}
