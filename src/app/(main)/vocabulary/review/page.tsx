import { getDueGapCards, listGaps } from "@/lib/actions/vocab-gaps";
import { GapReviewRunner } from "./_components/gap-review-runner";
import { GapList } from "./_components/gap-list";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vocabulary review" };

export const dynamic = "force-dynamic";

export default async function VocabReviewPage() {
  const [cards, rows] = await Promise.all([getDueGapCards(), listGaps()]);
  return (
    <div className="px-8 py-8 max-w-2xl mx-auto">
      <h1 className="text-[30px] font-bold tracking-[-0.025em] mb-1">Vocabulary review</h1>
      <p className="text-sm text-muted-foreground mb-6">The words that are due now.</p>
      <GapReviewRunner initialCards={cards} />

      <details className="mt-8">
        <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
          All words ({rows.length})
        </summary>
        <div className="mt-4">
          <GapList rows={rows} />
        </div>
      </details>
    </div>
  );
}
