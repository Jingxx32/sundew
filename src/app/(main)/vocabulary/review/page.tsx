import { getDueGapCards, listGaps } from "@/lib/actions/vocab-gaps";
import { GapReviewRunner } from "./_components/gap-review-runner";
import { GapList } from "./_components/gap-list";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vocabulary review" };

export const dynamic = "force-dynamic";

export default async function VocabReviewPage() {
  const [cards, rows] = await Promise.all([getDueGapCards(), listGaps()]);
  return (
    <div className="mx-auto max-w-2xl px-5 py-6 sm:px-8 sm:py-10">
      <h1 className="mb-1 text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">Vocabulary review</h1>
      <p className="mb-6 text-sm text-muted-foreground sm:text-base">The words that are due now.</p>
      <GapReviewRunner initialCards={cards} />

      <details className="mt-8 rounded-[20px] border border-border bg-surface px-5 py-4 shadow-card">
        <summary className="cursor-pointer text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
          All words ({rows.length})
        </summary>
        <div className="mt-4">
          <GapList rows={rows} />
        </div>
      </details>
    </div>
  );
}
