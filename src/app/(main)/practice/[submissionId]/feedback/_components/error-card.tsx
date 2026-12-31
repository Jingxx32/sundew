"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, BookOpen, Info, RotateCcw } from "lucide-react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { ERROR_TAXONOMY } from "@/lib/taxonomy";
import type { ErrorRecord, Rule } from "@/lib/db/schema";
import type { ErrorCategory } from "@/lib/taxonomy";
import type { RepeatedMistake } from "@/lib/feedback/repeated-mistakes";
import { CATEGORY_STYLES } from "@/lib/category-styles";
import { MicroDrillDialog } from "@/components/micro-drill-dialog";

/** The sentence an error sits in, split around the words that are wrong. */
export type ErrorSnippet = { before: string; text: string; after: string };

type Props = {
  error: ErrorRecord;
  index: number;
  snippet: ErrorSnippet;
  rule: Rule | null;
  /** Set when earlier essays had the same slip. */
  repeat: RepeatedMistake | null;
};

/** 3rd, 4th, 11th, 21st… */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th");
  return `${n}${suffix}`;
}

export function ErrorCard({ error, index, snippet, rule, repeat }: Props) {
  const [showCorrection, setShowCorrection] = useState(false);

  const category = error.category as ErrorCategory;
  const style = CATEGORY_STYLES[category];
  const categoryDef = ERROR_TAXONOMY[category];
  const subcategoryLabel =
    (categoryDef?.subcategories as Record<string, string>)?.[error.subcategory] ??
    error.subcategory;
  const frExamples = (error.frExamples as string[]) ?? [];

  return (
    <article
      id={`error-${index}`}
      aria-label={`Error ${index + 1}`}
      className="scroll-mt-6 space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card transition-colors target:border-accent/50 target:ring-2 target:ring-accent/40"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface-muted px-1.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
          {index + 1}
        </span>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${style.chip}`}
        >
          {categoryDef?.label ?? category}
        </span>
        <span className="text-xs text-muted-foreground">{subcategoryLabel}</span>
      </div>

      <p lang="fr" className="text-[15px] leading-relaxed">
        {snippet.before}
        <mark className={`${style.mark} rounded-sm px-0.5 font-medium text-foreground`}>{snippet.text}</mark>
        {snippet.after}
      </p>

      <p className="text-sm leading-relaxed text-muted-foreground">{error.explanationEn}</p>

      {repeat && (
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
          <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-focus-star" aria-hidden="true" />
          <span>
            <span className="font-semibold text-foreground">{ordinal(repeat.essayNumber)} essay with this slip.</span>{" "}
            Last time: <span lang="fr" className="line-through">{repeat.lastTime.original}</span> →{" "}
            <span lang="fr" className="font-medium text-foreground">{repeat.lastTime.correction}</span>
          </span>
        </p>
      )}

      {/* The corrected words, examples and rule all give the answer away, so they open together. */}
      {showCorrection && (
        <div className="space-y-3 rounded-xl bg-surface-muted p-4">
          <p lang="fr" className="text-[15px] leading-relaxed">
            {snippet.before}
            <span className="rounded-sm bg-success-soft px-0.5 font-semibold text-success">{error.correction}</span>
            {snippet.after}
          </p>

          {frExamples.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-muted-foreground">Examples</div>
              <ul lang="fr" className="space-y-0.5">
                {frExamples.map((ex, i) => (
                  <li key={i} className="text-sm text-muted-foreground">{ex}</li>
                ))}
              </ul>
            </div>
          )}

          {rule && (
            <PopoverPrimitive.Root>
              <PopoverPrimitive.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded py-0.5 text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {rule.name}
                  <Info className="h-3 w-3" aria-hidden="true" />
                </button>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  side="top"
                  align="start"
                  sideOffset={6}
                  className="z-50 w-72 space-y-3 rounded-xl border border-border bg-surface p-4 shadow-lg"
                >
                  <p className="text-xs font-medium">{rule.name}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">{rule.descriptionEn}</p>
                  {(rule.examples as string[] | null)?.map((ex, i) => (
                    <p key={i} className="border-l-2 border-border pl-2 text-xs text-muted-foreground">
                      {ex}
                    </p>
                  ))}
                  <PopoverPrimitive.Arrow className="fill-border" />
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button
          type="button"
          aria-expanded={showCorrection}
          onClick={() => setShowCorrection((s) => !s)}
          className="inline-flex items-center gap-1 rounded py-1 text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          {showCorrection ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              Hide correction
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              Show correction
            </>
          )}
        </button>
        {error.microDrill && (
          <MicroDrillDialog
            errorId={error.id}
            microDrill={error.microDrill}
            original={error.original}
            correction={error.correction}
          />
        )}
      </div>
    </article>
  );
}
