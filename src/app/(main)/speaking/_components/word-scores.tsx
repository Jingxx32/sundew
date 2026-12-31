"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { TurnAssessment } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

/**
 * Renders the reference sentence with per-word colour from Azure scores.
 * Tapping or focusing a word opens a popover with accuracy, miscue type, and phoneme breakdown
 * so mobile/tablet and keyboard learners can inspect pronunciation feedback.
 */
export function WordScores({ words }: { words: TurnAssessment["words"] }) {
  return (
    <p lang="fr" className="text-[17px] leading-relaxed">
      {words.map((w, i) => {
        const colorClass = cn(
          "rounded px-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          w.errorType === "Omission" && "bg-danger/10 text-danger line-through",
          w.errorType === "Insertion" && "bg-warning/10 text-muted-foreground italic",
          w.errorType === "Mispronunciation" && "text-danger underline decoration-wavy",
          w.errorType === "None" &&
            (w.accuracyScore >= 80
              ? "text-success"
              : w.accuracyScore >= 60
                ? "text-warning"
                : "text-danger"),
        );

        return (
          <span key={i}>
            <PopoverPrimitive.Root>
              <PopoverPrimitive.Trigger asChild>
                <button
                  type="button"
                  aria-label={`${w.word}: score ${Math.round(w.accuracyScore)}${w.errorType !== "None" ? `, ${w.errorType}` : ""}`}
                  className={cn(colorClass, "cursor-pointer hover:bg-surface")}
                >
                  {w.word}
                </button>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  side="top"
                  align="center"
                  sideOffset={6}
                  className="z-50 min-w-[140px] rounded-xl border border-border bg-surface p-2.5 text-xs shadow-lg focus-visible:outline-none"
                >
                  <div className="flex items-baseline justify-between gap-3 font-semibold text-foreground">
                    <span lang="fr">{w.word}</span>
                    <span className="font-mono tabular-nums text-accent">{Math.round(w.accuracyScore)}</span>
                  </div>
                  {w.errorType !== "None" && (
                    <p className="mt-0.5 text-[11px] font-medium text-danger">{w.errorType}</p>
                  )}
                  {w.phonemes.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 border-t border-border/70 pt-1.5 font-mono tabular-nums">
                      {w.phonemes.map((p, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            "rounded bg-surface-muted px-1.5 py-0.5",
                            p.accuracyScore >= 80
                              ? "text-success"
                              : p.accuracyScore >= 60
                                ? "text-warning"
                                : "text-danger",
                          )}
                        >
                          /{p.phoneme}/ {Math.round(p.accuracyScore)}
                        </span>
                      ))}
                    </div>
                  )}
                  <PopoverPrimitive.Arrow className="fill-border" />
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>{" "}
          </span>
        );
      })}
    </p>
  );
}
