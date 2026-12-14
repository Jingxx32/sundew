import { RotateCcw } from "lucide-react";
import type { RepeatedMistakeWithRule } from "@/lib/feedback/repeated-mistakes-query";
import {
  PatternPracticeLockedNote,
  PracticeFromPatternButton,
} from "@/app/(main)/progress/_components/top-patterns-action";

/** 3rd, 4th, 11th, 21st… */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen
    ? "th"
    : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ??
      "th");
  return `${n}${suffix}`;
}

/** Mistakes in this essay the learner also made in earlier essays; nothing when none repeat. */
export function RepeatedMistakesCard({
  items,
}: {
  items: RepeatedMistakeWithRule[];
}) {
  if (items.length === 0) return null;

  return (
    <div className="bg-surface rounded-2xl shadow-card p-6 space-y-4">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-accent">
        <RotateCcw className="h-3.5 w-3.5" />
        Same slip again
      </div>

      <div className="space-y-3">
        {items.map((item) => (
          <div
            key={item.subcategory}
            className="bg-surface-muted rounded-xl p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium">
                {item.label}
                <span className="text-muted-foreground font-normal">
                  {" "}
                  · {ordinal(item.essayNumber)} essay
                </span>
              </p>
              <PracticeFromPatternButton
                category={item.category}
                subcategory={item.subcategory}
              />
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-xs font-semibold text-muted-foreground pt-0.5">
                This time
              </dt>
              <dd>{item.thisTime.original}</dd>
              <dt className="text-xs font-semibold text-muted-foreground pt-0.5">
                Last time
              </dt>
              <dd>
                <span className="line-through text-muted-foreground">
                  {item.lastTime.original}
                </span>
                <span className="text-muted-foreground"> → </span>
                <span className="font-medium">{item.lastTime.correction}</span>
              </dd>
            </dl>

            {item.rule && (
              <details className="text-xs">
                <summary className="cursor-pointer text-accent hover:underline">
                  Rule
                </summary>
                <p className="mt-2 text-muted-foreground leading-relaxed">
                  {item.rule.descriptionEn}
                </p>
                {item.rule.examples.map((ex, i) => (
                  <p
                    key={i}
                    className="mt-1 text-muted-foreground border-l-2 border-border pl-2"
                  >
                    {ex}
                  </p>
                ))}
              </details>
            )}
          </div>
        ))}
      </div>

      <PatternPracticeLockedNote />
    </div>
  );
}
