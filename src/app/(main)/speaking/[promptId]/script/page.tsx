export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getPromptWithScript } from "@/lib/actions/speaking";
import { ScriptWorkbench } from "../../_components/script-workbench";
import { pageGate } from "@/lib/access/page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Speaking script" };

export default async function ScriptPracticePage({
  params,
}: {
  params: Promise<{ promptId: string }>;
}) {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const { promptId } = await params;
  const { prompt, script } = await getPromptWithScript(promptId);

  return (
    <div className="mx-auto max-w-5xl px-5 py-6 sm:px-10 sm:py-10">
      <Link
        href="/speaking"
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-6"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Expression orale
      </Link>
      <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
        Tâche {prompt.task}
      </p>
      <h1 className="text-2xl font-semibold tracking-[-0.025em] mb-2">{prompt.prompt}</h1>
      {prompt.context && <p className="text-sm text-muted-foreground mb-6">{prompt.context}</p>}
      <ScriptWorkbench prompt={prompt} initialScript={script} />
    </div>
  );
}
