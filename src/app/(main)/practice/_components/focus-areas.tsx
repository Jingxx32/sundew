import Link from "next/link";
import { ChevronRight, Sparkles } from "lucide-react";
import type { TodayFocusArea } from "@/lib/actions/today";

export function FocusAreas({ areas }: { areas: TodayFocusArea[] }) {
  if (areas.length === 0) {
    return (
      <div className="flex flex-1 items-center rounded-[18px] bg-surface-muted px-5 py-6">
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          Complete a writing task to build evidence-backed focus areas. One error will be shown as an observation, not a recurring weakness.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {areas.map((area) => (
        <Link
          key={`${area.category}:${area.label}`}
          href={area.href}
          className="group flex items-center justify-between gap-4 rounded-[16px] bg-surface-muted px-4 py-3.5 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-focus-star-soft text-focus-star">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-foreground transition-colors group-hover:text-accent">
                {area.label}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {area.submissionCount >= 2
                  ? `Observed in ${area.submissionCount} different submissions`
                  : "Observed in one submission"}
              </p>
            </div>
          </div>
          <ChevronRight
            className="h-4 w-4 shrink-0 text-subtle-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
            aria-hidden="true"
          />
        </Link>
      ))}
    </div>
  );
}
