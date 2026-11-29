import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { listNotebookCards } from "@/lib/actions/tcf-notebook";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { SKILL_LABELS } from "@/lib/tcf/display";
import { NotebookList } from "../../_components/notebook-list";
import { toListCards } from "../../_components/notebook-cards";

export const metadata: Metadata = { title: "Listening notebook" };

export default async function ListeningNotebookPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { locked, sampleOnly } = await tcfPracticePageGate();
  if (locked) return locked;
  const { status: raw } = await searchParams;
  const status = raw === "dismissed" ? "dismissed" : "active";
  const cards = await listNotebookCards("listening", status);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-[38px] font-bold tracking-[-0.025em]">Notebook</h1>
        <Link href="/listening" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {SKILL_LABELS.listening}
        </Link>
      </header>
      <NotebookList
        cards={toListCards(cards)}
        status={status}
        skill="listening"
        sampleOnly={sampleOnly}
      />
    </div>
  );
}
