export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getPromptWithScript } from "@/lib/actions/speaking";
import { bankHrefFrom } from "@/lib/tcf-speaking/bank-url";
import { frenchSpacing } from "@/lib/text";
import { ScriptWorkbench } from "../../_components/script-workbench";
import { pageGate } from "@/lib/access/page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pronunciation lab" };

export default async function ScriptPracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ promptId: string }>;
  searchParams: Promise<{ bank?: string }>;
}) {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const [{ promptId }, { bank }] = await Promise.all([params, searchParams]);
  const { prompt, script } = await getPromptWithScript(promptId);
  // Bank prompts keep their scenario title in `context`; the sample ones keep a note to the learner there.
  const title = prompt.tcfSpeakingTaskId ? prompt.context : null;

  return (
    <div className="mx-auto max-w-3xl px-5 py-6 sm:px-10 sm:py-10">
      <Link
        href={typeof bank === "string" ? bankHrefFrom(bank) : "/speaking"}
        className="inline-flex items-center gap-1 rounded text-[15px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {typeof bank === "string" ? "Speaking bank" : "Speaking"}
      </Link>
      <h1 className="mt-2.5 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] sm:text-[34px]">{title ?? `Tâche ${prompt.task}`}</h1>
      <p className="mt-1.5 text-[15px] text-muted-foreground">
        {title ? `Tâche ${prompt.task} · Pronunciation lab` : "Pronunciation lab"}
      </p>
      <p lang="fr" className="mt-5 text-[17px] leading-relaxed">{frenchSpacing(prompt.prompt)}</p>
      {!title && prompt.context && (
        <p lang="fr" className="mt-2 text-[15px] text-muted-foreground">{frenchSpacing(prompt.context)}</p>
      )}
      <ScriptWorkbench prompt={prompt} initialScript={script} />
    </div>
  );
}
