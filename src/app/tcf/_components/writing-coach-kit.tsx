"use client";

import { useState } from "react";
import { Eye, EyeOff, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { articleParagraphs } from "@/lib/tcf-writing/coach/article";
import type { CoachArticleEntry, IdeaMap } from "@/lib/tcf-writing/coach/schemas";

/**
 * Shown above WritingForm after (or alongside) a coaching session: keeps the learner's
 * phrase kit and outline visible while typing, with an optional read-only peek at their
 * own article (copy disabled so they still type the message themselves).
 */
export function WritingCoachKit({
  ideaMap,
  article,
  articleWords,
  onOpenCoach,
}: {
  ideaMap: IdeaMap;
  article: CoachArticleEntry[];
  articleWords: number;
  onOpenCoach: () => void;
}) {
  const [peek, setPeek] = useState(false);

  const phrases = ideaMap.parts.flatMap((part) =>
    part.keyPhrases.map((kp) => ({ ...kp, partId: part.id })),
  );

  return (
    <div className="mb-4 space-y-3 rounded-[14px] border border-border bg-surface-muted/70 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">Your phrase kit</span>
          <Chip>
            {ideaMap.taskCheck.audience} · {ideaMap.taskCheck.pronoun}
          </Chip>
          {article.length > 0 && <Chip>{articleWords} words in your article</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {article.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => setPeek((v) => !v)}>
              {peek ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
              {peek ? "Hide my article" : "Peek my article"}
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={onOpenCoach}>
            Back to coach
          </Button>
        </div>
      </div>

      {phrases.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {phrases.map((kp, i) => (
            <span
              key={`${kp.partId}-${i}`}
              className="inline-flex items-center rounded-md border border-border bg-surface px-2.5 py-1 text-xs"
              title={kp.trap ? `${kp.meaning} — Watch out: ${kp.trap}` : kp.meaning}
            >
              <strong className="font-semibold text-foreground">{kp.fr}</strong>
              <span className="ml-1.5 text-muted-foreground">{kp.meaning}</span>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Outline:</span>
        {ideaMap.parts.map((part, i) => (
          <span key={part.id}>
            {i > 0 ? " → " : ""}
            {part.connector ? `${part.connector} ` : ""}
            {part.ideas[0]}
          </span>
        ))}
      </div>

      {peek && article.length > 0 && (
        <div
          className="select-none space-y-1.5 rounded-[10px] border border-dashed border-border bg-surface px-3.5 py-3 text-sm leading-relaxed text-foreground"
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
        >
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
            Read-only peek — retype it in your own words below
          </p>
          {articleParagraphs(article).map((paragraph) => (
            <p key={paragraph.entries[0].id}>{paragraph.entries.map((e) => e.text).join(" ")}</p>
          ))}
        </div>
      )}
    </div>
  );
}
