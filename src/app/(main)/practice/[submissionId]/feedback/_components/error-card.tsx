"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, BookOpen, Info } from "lucide-react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { ERROR_TAXONOMY } from "@/lib/taxonomy";
import type { ErrorRecord, Rule } from "@/lib/db/schema";
import type { ErrorCategory } from "@/lib/taxonomy";
import { CATEGORY_STYLES } from "@/lib/category-styles";
import { MicroDrillDialog } from "@/components/micro-drill-dialog";

type Props = {
  error: ErrorRecord;
  index: number;
  rule?: Rule | null;
};

export function ErrorCard({ error, index, rule }: Props) {
  const [showCorrection, setShowCorrection] = useState(false);

  const category = error.category as ErrorCategory;
  const style = CATEGORY_STYLES[category];
  const categoryDef = ERROR_TAXONOMY[category];
  const subcategoryLabel =
    (categoryDef?.subcategories as Record<string, string>)?.[error.subcategory] ??
    error.subcategory;
  const frExamples = (error.frExamples as string[]) ?? [];

  return (
    <div
      id={`error-${index}`}
      className="scroll-mt-6 space-y-3 rounded-xl bg-surface-muted p-4 transition-colors target:bg-accent-soft/45 target:ring-2 target:ring-accent/50"
    >
      {/* Header: number + category chip + subcategory label */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface px-1.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
          {index + 1}
        </span>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${style.chip}`}
        >
          {categoryDef?.label ?? category}
        </span>
        <span className="text-xs text-muted-foreground">{subcategoryLabel}</span>
      </div>

      {/* Original */}
      <div className="space-y-0.5">
        <div className="text-xs font-semibold text-muted-foreground">
          Original
        </div>
        <p className="text-sm line-through text-muted-foreground">{error.original}</p>
      </div>

      {/* Show correction toggle — two-click per §5.5 No spoilers */}
      <button
        type="button"
        aria-expanded={showCorrection}
        onClick={() => setShowCorrection((s) => !s)}
        className="inline-flex items-center gap-1 rounded py-0.5 text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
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

      {showCorrection && (
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-muted-foreground">
            Correction
          </div>
          <p className="text-sm font-medium text-foreground">{error.correction}</p>
        </div>
      )}

      {/* Explanation */}
      <p className="text-sm text-foreground leading-relaxed">{error.explanationEn}</p>

      {/* Trigger context — subtle, only when present */}
      {error.triggerContext && (
        <p className="text-xs text-muted-foreground italic">Context: {error.triggerContext}</p>
      )}

      {/* French examples */}
      {frExamples.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-semibold text-muted-foreground">
            Examples
          </div>
          <ul className="space-y-0.5">
            {frExamples.map((ex, i) => (
              <li key={i} className="text-xs text-muted-foreground">
                {ex}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Rule inline card with Popover */}
      {error.ruleId && (
        <div className="flex items-center gap-1.5">
          <BookOpen className="h-3 w-3 text-muted-foreground shrink-0" />
          {rule ? (
            <PopoverPrimitive.Root>
              <PopoverPrimitive.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded py-0.5 text-xs text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  {rule.name}
                  <Info className="h-3 w-3" aria-hidden="true" />
                </button>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  side="top"
                  align="start"
                  sideOffset={6}
                  className="z-50 w-72 rounded-xl border border-border bg-surface shadow-lg p-4 space-y-3"
                >
                  <p className="text-xs font-medium">{rule.name}</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {rule.descriptionEn}
                  </p>
                  {(rule.examples as string[] | null)?.map((ex, i) => (
                    <p
                      key={i}
                      className="text-xs text-muted-foreground border-l-2 border-border pl-2"
                    >
                      {ex}
                    </p>
                  ))}
                  <PopoverPrimitive.Arrow className="fill-border" />
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
          ) : (
            <span className="text-xs text-muted-foreground">Rule: {error.ruleId}</span>
          )}
        </div>
      )}

      {/* Micro-drill trigger */}
      {error.microDrill && (
        <div className="pt-1 border-t border-border/60">
          <MicroDrillDialog
            errorId={error.id}
            microDrill={error.microDrill}
            original={error.original}
            correction={error.correction}
          />
        </div>
      )}
    </div>
  );
}
