"use client";

import { useState } from "react";
import { Chip } from "@/components/ui/chip";
import type { Document, WritingTask } from "@/lib/db/schema";

type Props = {
  task?: WritingTask | null;
  doc: Document | null;
};

const PREVIEW_LEN = 500;

function truncateAtWord(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen);
  const boundary = sliced.lastIndexOf(" ");
  return boundary > maxLen * 0.7 ? sliced.slice(0, boundary) : sliced;
}

export function SourceExcerpt({ task, doc }: Props) {
  const [expanded, setExpanded] = useState(false);
  const targetWords = (task?.targetWords as string[] | null) ?? [];
  const targetGrammar = (task?.targetGrammar as string[] | null) ?? [];
  const docMissing = Boolean(task?.documentId && !doc);
  const showToggle = Boolean(doc && doc.content.length > PREVIEW_LEN);
  const displayText = doc ? (expanded ? doc.content : truncateAtWord(doc.content, PREVIEW_LEN)) : "";

  if (!task && !doc) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <p className="text-sm italic text-muted-foreground">Prompt unavailable</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-card">
      {task?.promptEn && (
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-accent">Task prompt</div>
          <p className="text-sm leading-relaxed text-foreground">{task.promptEn}</p>
          {targetWords.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs font-medium text-muted-foreground">Use</span>
              {targetWords.map((w) => (
                <Chip key={w}>{w}</Chip>
              ))}
            </div>
          )}
          {targetGrammar.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-xs font-medium text-muted-foreground">Grammar</span>
              {targetGrammar.map((g) => (
                <Chip key={g} variant="accent">
                  {g.replace(/_/g, " ")}
                </Chip>
              ))}
            </div>
          )}
        </div>
      )}

      {doc && (
        <div className={task?.promptEn ? "space-y-2.5 border-t border-border/70 pt-4" : "space-y-2.5"}>
          <div className="text-xs font-semibold text-accent">Source</div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {displayText}
            {!expanded && showToggle && "…"}
          </p>
          {showToggle && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((e) => !e)}
              className="rounded text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      )}

      {docMissing && (
        <p className="border-t border-border/70 pt-3 text-xs italic text-muted-foreground">
          Original source document was removed.
        </p>
      )}
    </div>
  );
}
