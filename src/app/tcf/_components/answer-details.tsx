"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { transcriptPanel } from "@/lib/tcf/reveal";
import type { TcfQuestionForDrill } from "@/lib/actions/tcf";
import { ExplanationPanel } from "./explanation-panel";
import { MarkGapFloater } from "./mark-gap-floater";

/** The single control that opens or closes everything the explanation adds. */
export function ExplanationToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Button variant="soft" size="sm" onClick={onToggle} aria-expanded={open}>
      {open ? "Hide explanation" : "Show explanation"}
      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden="true" />
    </Button>
  );
}

/**
 * Transcript and explanation below the question card. The raw transcript stays
 * while collapsed; when the explanation is open and rewrites the recording itself,
 * the rewritten one replaces it (see `transcriptPanel`).
 */
export function AnswerDetails({
  question,
  skill,
  explanationOpen,
  markGaps,
  showTranscript,
}: {
  question: TcfQuestionForDrill;
  skill: "listening" | "reading";
  explanationOpen: boolean;
  markGaps: boolean;
  /** Off where the page already shows the transcript above the question (the question bank). */
  showTranscript: boolean;
}) {
  const showRaw =
    showTranscript &&
    transcriptPanel({ transcript: question.transcript, explanation: question.explanation, explanationOpen }) === "raw";

  const raw = (
    <div className="mt-6 rounded-[18px] border border-border bg-surface px-[22px] py-[18px]">
      <p className="mb-2 text-sm font-semibold text-muted-foreground">Transcript</p>
      <p className="reading-prose whitespace-pre-wrap">{question.transcript}</p>
    </div>
  );

  return (
    <>
      {showRaw && (markGaps ? <MarkGapFloater skill={skill} questionId={question.id}>{raw}</MarkGapFloater> : raw)}
      {explanationOpen && question.explanation && (
        <div className="mt-6">
          <ExplanationPanel markdown={question.explanation} />
        </div>
      )}
    </>
  );
}
