import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DrillRunner } from "../_components/drill-runner";
import { ReviewHistory } from "../_components/review-history";
import { ReviewQueueList, type ReviewQueueEntry } from "./_components/review-queue-list";
import { LEVEL_ORDER, SKILL_LABELS } from "@/lib/tcf/display";
import { getTcfQuestionHistory, getTcfReviewItem, getTcfReviewQueue, type TcfLevel } from "@/lib/actions/tcf";
import { getTcfQuestionNotes } from "@/lib/actions/settings";
import { reviewReason } from "@/lib/tcf/learning";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "TCF review" };

const PILL_BASE =
  "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";

export default async function TcfReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ skill?: string; level?: string; tag?: string; q?: string }>;
}) {
  const { locked, sampleOnly } = await tcfPracticePageGate();
  if (locked) return locked;
  const params = await searchParams;
  const skill = params.skill === "listening" || params.skill === "reading" ? params.skill : undefined;
  const level = LEVEL_ORDER.includes(params.level as TcfLevel) ? (params.level as TcfLevel) : undefined;
  const queue = await getTcfReviewQueue({ skill, level, tag: params.tag });
  const tags = [...new Set(queue.flatMap((item) => item.skillTags ?? []))].sort();

  const base = new URLSearchParams();
  if (skill) base.set("skill", skill);
  if (level) base.set("level", level);
  if (params.tag) base.set("tag", params.tag);
  const withQuestion = (id: string) => `/tcf/review?${new URLSearchParams({ ...Object.fromEntries(base), q: id }).toString()}`;
  // Always name the question in the URL: answering can take it out of the queue on the
  // refresh that follows, and it must stay on screen until the learner moves on.
  if (!params.q && queue[0]) redirect(withQuestion(queue[0].id));
  const selected = queue.find((item) => item.id === params.q) ?? (params.q ? await getTcfReviewItem(params.q) : null) ?? queue[0];
  const position = selected ? queue.findIndex((item) => item.id === selected.id) : -1;
  const next = position >= 0 ? queue[position + 1] : queue.find((item) => item.id !== selected?.id);
  const dateFormat = new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" });

  const [history, questionNotes] = selected
    ? await Promise.all([getTcfQuestionHistory(selected.id), getTcfQuestionNotes()])
    : [[], {}];

  const queueEntries: ReviewQueueEntry[] = queue.map((item) => ({
    id: item.id,
    href: withQuestion(item.id),
    level: item.level,
    skill: item.skill,
    testLabel: item.testLabel,
    orderIndex: item.orderIndex,
    reason: reviewReason(item.learning),
    dateLabel: item.learning.lastAnsweredAt ? dateFormat.format(item.learning.lastAnsweredAt) : null,
  }));

  return (
    <div className="mx-auto max-w-6xl pb-6">
      <Link href={`/${skill ?? "listening"}`} className="mb-3 flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {SKILL_LABELS[skill ?? "listening"]}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">Questions to retry</h1>
          <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
            Answer first; earlier answers and explanations appear only afterwards.
          </p>
        </div>
        {skill && (
          <Button asChild variant="outline" size="sm" className="sm:h-9 sm:px-4 sm:text-[15px]">
            <Link href={`/notebook?source=${skill}`}>
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Notebook
            </Link>
          </Button>
        )}
      </div>

      {/* Horizontal scroll on phones so filters stay one neat row instead of pushing the question off-screen */}
      <div className="-mx-4 mt-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:mt-5 sm:flex-wrap sm:overflow-visible sm:px-0">
        <Link
          href="/tcf/review"
          className={`${PILL_BASE} ${!skill ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-foreground"}`}
        >
          All skills
        </Link>
        {(["listening", "reading"] as const).map((item) => (
          <Link
            key={item}
            href={`/tcf/review?skill=${item}${level ? `&level=${level}` : ""}`}
            className={`${PILL_BASE} ${skill === item ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-foreground"}`}
          >
            {SKILL_LABELS[item]}
          </Link>
        ))}
        {LEVEL_ORDER.map((item) => (
          <Link
            key={item}
            href={`/tcf/review?${new URLSearchParams({ ...(skill ? { skill } : {}), level: item }).toString()}`}
            className={`${PILL_BASE} font-mono ${level === item ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-foreground"}`}
          >
            {item}
          </Link>
        ))}
        {tags.map((tag) => (
          <Link
            key={tag}
            href={`/tcf/review?${new URLSearchParams({ ...(skill ? { skill } : {}), ...(level ? { level } : {}), tag }).toString()}`}
            className={`${PILL_BASE} ${params.tag === tag ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-foreground"}`}
          >
            {tag}
          </Link>
        ))}
      </div>

      {!selected ? (
        <div className="mt-6 rounded-[24px] border border-dashed border-border bg-surface/60 px-6 py-14 text-center text-muted-foreground sm:mt-8 sm:px-8">
          No questions to retry with these filters.
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:mt-8 lg:grid-cols-[240px_1fr] lg:gap-6">
          <ReviewQueueList items={queueEntries} selectedId={selected.id} />
          <div className="min-w-0">
            <DrillRunner
              key={selected.id}
              questions={[selected]}
              learning={[selected.learning]}
              skill={selected.skill}
              level={selected.level}
              mode="review"
              layout="single"
              nextHref={next ? withQuestion(next.id) : null}
              syncUrl={false}
              sampleOnly={sampleOnly}
              questionNotes={questionNotes}
            />
            <ReviewHistory questionId={selected.id} initialHistory={history} />
          </div>
        </div>
      )}
    </div>
  );
}
