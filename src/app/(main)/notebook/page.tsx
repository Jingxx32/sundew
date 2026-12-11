import type { Metadata } from "next";
import { getNotebook } from "@/lib/actions/tcf-notebook";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import type { NotebookSource } from "@/lib/tcf/notebook/queries";
import { NotebookList } from "../_components/notebook-list";
import { toListCards } from "../_components/notebook-cards";

export const metadata: Metadata = { title: "Notebook" };

const SOURCES: NotebookSource[] = ["all", "listening", "reading", "library"];

export default async function NotebookPage({ searchParams }: { searchParams: Promise<{ source?: string; status?: string }> }) {
  const { locked, sampleOnly } = await tcfPracticePageGate();
  if (locked) return locked;
  const { source: rawSource, status: rawStatus } = await searchParams;
  const source = SOURCES.find((s) => s === rawSource) ?? "all";
  const status = rawStatus === "dismissed" ? "dismissed" : "active";
  const cards = await getNotebook(source, status);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-8">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Notebook</h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          Grammar, listening, comprehension and word notes saved from practice
        </p>
      </header>
      <NotebookList cards={toListCards(cards)} source={source} status={status} sampleOnly={sampleOnly} />
    </div>
  );
}
