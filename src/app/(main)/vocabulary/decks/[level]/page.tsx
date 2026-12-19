import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { CEFR_CHIP_CLASSES, CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import { getLevelDetail } from "@/lib/actions/vocab-decks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LevelDeckBrowser } from "./_components/level-deck-browser";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

function parseLevel(raw: string): CefrLevel | null {
  const upper = raw.toUpperCase();
  return CEFR_LEVELS.includes(upper as CefrLevel) ? (upper as CefrLevel) : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ level: string }>;
}): Promise<Metadata> {
  const { level } = await params;
  const parsed = parseLevel(level);
  return { title: parsed ? `${parsed} Vocabulary` : "Vocabulary Deck" };
}

export default async function LevelDeckPage({
  params,
}: {
  params: Promise<{ level: string }>;
}) {
  const { level: rawLevel } = await params;
  const level = parseLevel(rawLevel);
  if (!level) notFound();

  const detail = await getLevelDetail(level);
  const { summary } = detail;
  const slug = level.toLowerCase();
  const completed = summary.known + summary.mastered;
  const completedPct = summary.total > 0 ? Math.round((completed / summary.total) * 100) : 0;
  const learningPct = summary.total > 0 ? Math.round((summary.learning / summary.total) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <div className="mb-5">
        <Link
          href="/vocabulary?tab=decks"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All levels
        </Link>
      </div>

      <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="mb-2 flex items-center gap-2.5">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ring-1 ring-inset",
                CEFR_CHIP_CLASSES[level],
              )}
            >
              TCF {level}
            </span>
            <span className="text-sm text-muted-foreground tabular-nums">
              {summary.total.toLocaleString()} words · {summary.packCount} packs
            </span>
          </div>
          <h1 className="text-[36px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[48px]">
            {level} Vocabulary
          </h1>
          <p className="mt-2 text-base text-muted-foreground">
            High-frequency words from TCF Canada listening and reading questions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {summary.due > 0 && (
            <Button asChild size="lg" variant={summary.newCount > 0 ? "outline" : "default"}>
              <Link href={`/vocabulary/decks/${slug}/study?mode=review`}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Review due ({summary.due})
              </Link>
            </Button>
          )}
          {summary.newCount > 0 && (
            <Button asChild size="lg">
              <Link href={`/vocabulary/decks/${slug}/study?mode=learn`}>
                Learn new ({Math.min(15, summary.newCount)})
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </header>

      {/* Progress summary bar */}
      <section className="mb-8 rounded-[20px] border border-border bg-surface p-5 shadow-card sm:p-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-foreground tabular-nums">
            {completed.toLocaleString()} / {summary.total.toLocaleString()} known or mastered ({completedPct}%)
          </span>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-success" />
              Known {summary.known} · Mastered {summary.mastered}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-accent/70" />
              Learning {summary.learning} ({summary.due} due)
            </span>
            <span>New {summary.newCount}</span>
          </div>
        </div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
          {completedPct > 0 && (
            <div className="h-full bg-success transition-[width]" style={{ width: `${completedPct}%` }} />
          )}
          {learningPct > 0 && (
            <div
              className="h-full bg-accent/70 transition-[width]"
              style={{ width: `${Math.min(learningPct, 100 - completedPct)}%` }}
            />
          )}
        </div>
      </section>

      <LevelDeckBrowser level={level} initialPacks={detail.packs} initialWords={detail.words} />
    </div>
  );
}
