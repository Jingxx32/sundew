import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getVocabEntries } from "@/lib/actions/vocabulary";
import { getCefrLevel } from "@/lib/actions/settings";
import { getDueGapCount } from "@/lib/actions/vocab-gaps";
import { Button } from "@/components/ui/button";
import { VocabBrowser } from "./_components/vocab-browser";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vocabulary" };

export const dynamic = "force-dynamic";

export default async function VocabularyPage() {
  const [entries, level, dueCount] = await Promise.all([
    getVocabEntries(),
    getCefrLevel(),
    getDueGapCount(),
  ]);
  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Vocabulary</h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            Every word you looked up while reading or practising TCF
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline">
            <Link href="/notebook">Notebook</Link>
          </Button>
          <Button asChild variant={dueCount > 0 ? "default" : "outline"}>
            <Link href="/vocabulary/review">
              Review ({dueCount})
              {dueCount > 0 && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Link>
          </Button>
        </div>
      </header>
      <VocabBrowser initialEntries={entries} learnerLevel={level ?? "A2"} />
    </div>
  );
}
