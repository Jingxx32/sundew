import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import type { TodayFocusArea } from "@/lib/actions/today";

export function FocusAreas({ areas }: { areas: TodayFocusArea[] }) {
  return (
    <section aria-labelledby="focus-areas-heading">
      <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-focus-star" /><h2 id="focus-areas-heading" className="text-sm font-semibold">Recent focus areas</h2></div>
      {areas.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-muted-foreground">Complete a writing task to build evidence-backed focus areas. One error will be shown as an observation, not a recurring weakness.</p>
      ) : (
        <div className="mt-3 divide-y divide-border">
          {areas.map((area) => (
            <Link key={`${area.category}:${area.label}`} href={area.href} className="flex items-center justify-between gap-4 py-3.5 group">
              <div><p className="text-sm font-medium group-hover:text-accent">{area.label}</p><p className="mt-0.5 text-xs text-muted-foreground">{area.submissionCount >= 2 ? `Observed in ${area.submissionCount} different submissions` : "Observed in one submission"}</p></div>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-accent" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
