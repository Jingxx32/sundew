import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import {
  getLastTcfPractice,
  getTcfLevelSummaries,
  getTcfProgressOverview,
  getTcfReviewCount,
  listTcfSets,
  type TcfLevel,
} from "@/lib/actions/tcf";
import { getNotebookSkillCounts } from "@/lib/actions/tcf-notebook";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LevelBadge } from "@/app/tcf/_components/level-badge";
import { LEVEL_LABELS, SKILL_LABELS } from "@/lib/tcf/display";

type TcfSkill = "listening" | "reading";

/** The official TCF section names stay French: they are the exam's own titles. */
const SECTION_NAMES: Record<TcfSkill, string> = {
  listening: "Compréhension orale",
  reading: "Compréhension écrite",
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * One TCF skill's home: resume, review entry, level drills, mock exams and notebook.
 * The route calls `tcfPracticePageGate()` first; `sampleOnly` is a guest on tests 1–2.
 */
export async function TcfSkillPage({ skill, sampleOnly }: { skill: TcfSkill; sampleOnly: boolean }) {
  const [summaries, sets, retryCount, progress, last, notebook] = await Promise.all([
    getTcfLevelSummaries(skill),
    listTcfSets(skill),
    getTcfReviewCount(skill),
    getTcfProgressOverview(skill),
    getLastTcfPractice(skill),
    getNotebookSkillCounts(skill),
  ]);
  const progressByLevel = new Map(progress.byLevel.map((entry) => [entry.level, entry]));
  // Summaries are scoped (a guest sees tests 1–2 only); set rows count every test, so a guest's
  // card can say how much of the level the sample covers.
  const allByLevel = (level: TcfLevel) => sets.reduce((total, set) => total + set.levelCounts[level], 0);
  const dueCount = retryCount + notebook.due;

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-[38px] font-bold tracking-[-0.025em]">{SKILL_LABELS[skill]}</h1>
        <p className="text-sm text-muted-foreground">{SECTION_NAMES[skill]}</p>
      </header>

      {last && (
        <Link
          href={`/tcf/drill?skill=${skill}&level=${last.level}`}
          className="mb-3 flex items-center justify-between gap-4 rounded-xl bg-primary px-5 py-4 text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <span className="text-sm font-semibold">
            Resume · {last.level} · {LEVEL_LABELS[last.level]}
          </span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}

      <Card className="mb-10 flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-foreground">
            Review{dueCount > 0 && ` · ${dueCount} due`}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {dueCount === 0
              ? "Nothing due"
              : `${plural(retryCount, "question")} to retry · ${plural(notebook.due, "notebook card")}`}
          </p>
        </div>
        {dueCount > 0 && (
          <Button asChild>
            <Link href={`/review?skill=${skill}`}>
              Start review
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </Card>

      <h2 className="mb-4 text-lg font-semibold">Practice by level</h2>
      {summaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
          <p className="text-xl text-foreground">No questions available.</p>
          <p className="mt-2 text-sm text-muted-foreground">Import the exercises to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {summaries.map((s) => {
            const stats = progressByLevel.get(s.level);
            const done = stats?.answered ?? 0;
            const card = (
              <Card
                className={`h-full px-6 py-5 transition-[border-color,box-shadow] ${
                  s.total === 0 ? "opacity-50" : "group-hover:border-accent/40 group-hover:shadow-card"
                }`}
              >
                <div className="mb-3 flex items-start justify-between">
                  <LevelBadge level={s.level} className="px-2 py-0.5 text-sm" />
                  {s.total > 0 && <span className="text-[11px] text-muted-foreground">{s.total} q.</span>}
                </div>
                <p className="text-base font-semibold leading-tight text-foreground">{LEVEL_LABELS[s.level]}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {s.total === 0
                    ? "No questions yet"
                    : sampleOnly
                      ? `${plural(s.total, "sample question")} · ${allByLevel(s.level)} for members`
                      : plural(s.sets, "test")}
                </p>
                {s.total > 0 && (
                  <div className="mt-3">
                    <div className="h-1 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full rounded-full bg-accent transition-[width]"
                        style={{ width: `${Math.round((done / s.total) * 100)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                      {done === 0 || !stats ? (
                        <span>Not started</span>
                      ) : (
                        <>
                          <span className="font-mono">
                            {done}/{s.total}
                          </span>
                          <span>· {stats.accuracy}% correct</span>
                          {stats.needsReview > 0 && <span className="text-danger">{stats.needsReview} to retry</span>}
                        </>
                      )}
                    </p>
                  </div>
                )}
              </Card>
            );
            return s.total === 0 ? (
              <div key={s.level}>{card}</div>
            ) : (
              <Link
                key={s.level}
                href={`/tcf/drill?skill=${skill}&level=${s.level}`}
                className="group block touch-manipulation rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                {card}
              </Link>
            );
          })}
        </div>
      )}

      {sets.length > 0 && (
        <section className="mt-12" aria-labelledby="mock-exams-heading">
          <h2 id="mock-exams-heading" className="text-lg font-semibold">Mock exams</h2>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">
            A full 39-question test (A1 → C2), scored at the end.
            {sets.some((s) => s.locked) && (
              <span className="ml-1 inline-flex items-center gap-1">
                <Lock className="h-3 w-3" aria-hidden="true" /> Members only
              </span>
            )}
          </p>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-7 md:grid-cols-10">
            {sets.map((s) => {
              if (s.locked) {
                return (
                  <div
                    key={s.id}
                    title="Members only"
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-border/50 bg-surface-muted/50 px-2 py-3 text-muted-foreground"
                  >
                    <span className="text-lg font-semibold">{s.testNumber}</span>
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span className="sr-only">Members only</span>
                  </div>
                );
              }
              const stats = progress.bySet[s.testNumber];
              const answered = stats?.answered ?? 0;
              const exam = stats?.lastExam ?? null;
              const started = answered > 0;
              return (
                <Link
                  key={s.id}
                  href={`/tcf/exam?skill=${skill}&test=${s.testNumber}`}
                  className={`group flex flex-col items-center justify-center gap-1 rounded-xl border bg-surface px-2 py-3 transition-[border-color,box-shadow] touch-manipulation hover:border-accent/40 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                    exam ? "border-accent/30" : started ? "border-warning/30" : "border-border/70"
                  }`}
                >
                  <span className="text-lg font-semibold text-foreground group-hover:text-accent">{s.testNumber}</span>
                  {/* Score of the last whole-exam run outranks the drill count:
                      it is the number this grid exists to show. */}
                  {exam ? (
                    <span className="font-mono text-[10px] font-medium text-accent">
                      {exam.score}/{exam.total}
                    </span>
                  ) : started ? (
                    <span className="font-mono text-[10px] text-warning">
                      {answered}/{s.totalCount}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-muted-foreground">{s.totalCount} q.</span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <Card className="mt-12 flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-foreground">Notebook</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {plural(notebook.cards, "card")} from {skill}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/${skill}/notebook`}>
            Browse
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </Card>
    </div>
  );
}
