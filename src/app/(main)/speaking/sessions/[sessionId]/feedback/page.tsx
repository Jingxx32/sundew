export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getSimulation } from "@/lib/actions/speaking-simulation";
import { FeedbackWorkbench } from "../../../_components/feedback-workbench";
import { pageGate } from "@/lib/access/page-gate";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Speaking feedback" };

export default async function FeedbackPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const locked = await pageGate("ai");
  if (locked) return locked;
  const { sessionId } = await params;
  const state = await getSimulation(sessionId);
  if (!state) notFound();
  return (
    <div className="mx-auto max-w-3xl px-5 py-6 sm:px-10 sm:py-10">
      <Link
        href={`/speaking/sessions/${sessionId}`}
        className="inline-flex items-center gap-1 rounded text-[15px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Saved conversation
      </Link>
      <h1 className="mt-2.5 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] sm:text-[34px]">Simulation feedback</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        Evidence from this conversation, not an official TCF score. Automatic transcription may contain errors.
      </p>
      <FeedbackWorkbench state={state} />
    </div>
  );
}
