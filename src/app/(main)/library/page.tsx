import { Suspense } from "react";
import { getMostRecentDocument, listDocuments } from "@/lib/actions/documents";
import { getErrorCountsByDocument } from "@/lib/actions/errors";
import { AddDocumentDialog } from "./_components/add-document-dialog";
import { ContinueReadingCard } from "./_components/continue-reading";
import { DocumentRow } from "./_components/document-row";
import { LibraryFilters } from "./_components/library-filters";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; q?: string }>;
}) {
  const { type, q } = await searchParams;

  const [docs, recent, errorCounts] = await Promise.all([
    listDocuments({ type, query: q }),
    getMostRecentDocument(),
    getErrorCountsByDocument(),
  ]);

  // Always fetch unfiltered counts for chip labels
  const allDocs = await listDocuments();
  const counts = countByType(allDocs);
  const totalWords = docs.reduce((sum, d) => sum + d.wordCount, 0);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      {/* Header */}
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
            Library
          </h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            {allDocs.length === 0
              ? "Your French reading material lives here"
              : `${allDocs.length} ${allDocs.length === 1 ? "document" : "documents"} · ${totalWords.toLocaleString()} words`}
          </p>
        </div>
        <AddDocumentDialog />
      </header>

      {/* Filter / Search bar */}
      <Suspense>
        <LibraryFilters counts={counts} />
      </Suspense>

      {/* Continue Reading hero card — only when not filtering */}
      {recent && !type && !q && (
        <div className="mb-10">
          <ContinueReadingCard document={recent} />
        </div>
      )}

      {/* Document list */}
      <div className="mb-3 text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {type || q ? `${docs.length} result${docs.length === 1 ? "" : "s"}` : "All documents"}
      </div>
      {docs.length === 0 ? (
        <EmptyState filtered={!!(type || q)} />
      ) : (
        <div className="rounded-[24px] border border-border bg-surface p-2 shadow-card sm:p-3">
          <div className="space-y-1">
            {docs.map((doc) => (
              <DocumentRow key={doc.id} document={doc} errorCount={errorCounts[doc.id] ?? 0} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function countByType(docs: Array<{ type: string }>) {
  const c: Record<string, number> = {};
  for (const d of docs) c[d.type] = (c[d.type] ?? 0) + 1;
  return c;
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="rounded-[24px] border border-dashed border-border bg-surface/60 px-8 py-16 text-center">
      <p className="text-xl font-bold tracking-[-0.015em] text-foreground">
        {filtered ? "No documents match your search." : "Your library is empty."}
      </p>
      <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted-foreground">
        {filtered
          ? "Try a different search term or remove the filter."
          : "Click Add Document to paste your first French text."}
      </p>
    </div>
  );
}
