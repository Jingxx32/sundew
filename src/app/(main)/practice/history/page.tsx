import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { listWritingHistory } from "@/lib/actions/tasks";
import { requirePageUser } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { frenchSpacing } from "@/lib/text";
import { answerFacts, feedbackLabel } from "../_components/past-answers";

export const metadata: Metadata = { title: "Writing history" };

/** Every answer the learner has written, newest first. Open to guests: their saved writing is here too. */
export default async function WritingHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requirePageUser();
  const { page: raw } = await searchParams;
  const parsed = Number(raw);
  const page = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
  const { rows, total, pages } = await listWritingHistory(page);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <Link href="/practice" className="flex w-fit items-center gap-1 text-[15px] text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Writing
      </Link>
      <h1 className="mt-2 text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Writing history</h1>
      <p className="mt-2.5 text-lg text-muted-foreground">
        {total === 0 ? "Your answers are saved here." : `${total} ${total === 1 ? "answer" : "answers"} saved, newest first`}
      </p>

      {rows.length === 0 ? (
        <p className="mt-8 rounded-[24px] border border-dashed border-border px-8 py-12 text-center text-base text-muted-foreground">
          {total === 0 ? "Nothing written yet." : "No answers on this page."}
        </p>
      ) : (
        <ul className="mt-8 divide-y divide-border overflow-hidden rounded-[24px] border border-border bg-surface shadow-card">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={`/practice/${row.id}/feedback`}
                className="group block px-5 py-5 transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 sm:px-7"
              >
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
                  <Chip variant={row.tache ? "accent" : "neutral"}>{row.tache ? `Tâche ${row.tache}` : "Own practice"}</Chip>
                  <span className="tabular-nums">{answerFacts(row)}</span>
                  <span className="ml-auto inline-flex items-center gap-1 font-semibold text-accent">
                    {/* On a phone the arrow alone keeps the row on one line; a waiting or failed state still shows. */}
                    <span className={row.feedbackStatus === "ready" ? "max-sm:sr-only" : undefined}>{feedbackLabel(row.feedbackStatus)}</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </span>
                <span lang={row.tache ? "fr" : undefined} className="mt-2.5 line-clamp-2 text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                  {frenchSpacing(row.prompt)}
                </span>
                <span lang="fr" className="mt-1.5 line-clamp-2 text-[15px] leading-relaxed text-muted-foreground">
                  {frenchSpacing(row.contentFr)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="History pages" className="mt-6 flex items-center justify-between">
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={`/practice/history?page=${Math.min(page - 1, pages)}`}>Newer</Link>
            </Button>
          ) : <span />}
          <span className="text-sm tabular-nums text-muted-foreground">{page} / {pages}</span>
          {page < pages ? (
            <Button asChild variant="outline">
              <Link href={`/practice/history?page=${page + 1}`}>Older</Link>
            </Button>
          ) : <span />}
        </nav>
      )}
    </div>
  );
}
