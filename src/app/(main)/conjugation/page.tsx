import {
  getDrillQueue,
  getConjugationStats,
} from "@/lib/actions/conjugation";
import { cn } from "@/lib/utils";
import { HomeCard } from "../_components/home-card";
import { DrillCard } from "./_components/drill-card";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Conjugation" };

export default async function ConjugationPage() {
  const [queue, stats] = await Promise.all([
    getDrillQueue(10),
    getConjugationStats(),
  ]);

  const fromErrorCount = queue.filter((d) => d.fromErrors).length;

  return (
    <div className="mx-auto max-w-4xl px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-8">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
          Conjugation
        </h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          {stats.totalAttempts === 0
            ? "Type the form, get the verdict — drills are seeded from your error archive"
            : `${stats.totalAttempts} ${stats.totalAttempts === 1 ? "attempt" : "attempts"} · ${Math.round((stats.totalCorrect / stats.totalAttempts) * 100)}% correct overall`}
          {fromErrorCount > 0 &&
            ` · ${fromErrorCount}/${queue.length} of this round from your errors`}
        </p>
      </header>

      <DrillCard queue={queue} />

      {/* D-8: drill mastery per verb/tense, weakest first */}
      {stats.byTarget.length > 0 && (
        <div className="mt-8">
          <HomeCard
            title="Mastery by verb · tense"
            subtitle="Weakest verb and tense combinations first"
          >
            <div className="divide-y divide-border border-t border-border">
              {stats.byTarget.slice(0, 10).map((t) => {
                const ratio = t.correct / t.attempts;
                const badgeClass =
                  t.correct === t.attempts
                    ? "bg-success-soft text-success"
                    : ratio >= 0.5
                      ? "bg-warning-soft text-warning"
                      : "bg-danger-soft text-danger";
                return (
                  <div
                    key={`${t.verb}-${t.tense}`}
                    className="flex items-center justify-between gap-4 px-6 py-3.5 text-sm sm:px-7"
                  >
                    <span>
                      <span className="font-semibold text-foreground">{t.verb}</span>
                      <span className="text-muted-foreground"> · {t.tense}</span>
                    </span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums", badgeClass)}>
                      {t.correct}/{t.attempts}
                    </span>
                  </div>
                );
              })}
            </div>
          </HomeCard>
        </div>
      )}
    </div>
  );
}
