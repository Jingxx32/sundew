import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import { getDeckStudySession } from "@/lib/actions/vocab-decks";
import { DeckStudyRunner } from "./_components/deck-study-runner";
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
  return { title: parsed ? `Study ${parsed} Vocabulary` : "Study Vocabulary" };
}

export default async function DeckStudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ level: string }>;
  searchParams: Promise<{ mode?: string; pack?: string }>;
}) {
  const [{ level: rawLevel }, { mode: rawMode, pack: rawPack }] = await Promise.all([
    params,
    searchParams,
  ]);
  const level = parseLevel(rawLevel);
  if (!level) notFound();

  const mode = rawMode === "review" ? "review" : "learn";
  const packNum = rawPack ? Number.parseInt(rawPack, 10) : undefined;
  const packNumber = packNum && Number.isFinite(packNum) && packNum > 0 ? packNum : undefined;

  const cards = await getDeckStudySession({ level, mode, packNumber });
  const slug = level.toLowerCase();

  return (
    <div className="mx-auto max-w-2xl px-5 py-6 sm:px-8 sm:py-10">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link
          href={`/vocabulary/decks/${slug}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to {level} deck
        </Link>
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {mode === "review" ? `${level} Review` : packNumber ? `${level} · Pack ${packNumber}` : `${level} New words`}
        </span>
      </div>

      <DeckStudyRunner
        key={`${level}-${mode}-${packNumber ?? "all"}`}
        level={level}
        mode={mode}
        packNumber={packNumber}
        initialCards={cards}
      />
    </div>
  );
}
