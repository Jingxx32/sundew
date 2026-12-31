import type { FeedbackResult } from "@/lib/ai/feedback";

/** Optional style improvements: nothing here was wrong. */
export function SuggestionsCard({ improvements }: { improvements: FeedbackResult["improvements"] }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
      <h2 className="text-sm font-semibold tabular-nums">Style suggestions ({improvements.length})</h2>
      <ul className="divide-y divide-border/70">
        {improvements.map((item, i) => (
          <li key={i} className="space-y-1.5 py-4 last:pb-0">
            <p lang="fr" className="text-sm leading-relaxed text-muted-foreground">{item.original}</p>
            <p lang="fr" className="text-sm font-medium leading-relaxed text-foreground">
              <span className="text-muted-foreground" aria-hidden="true">→ </span>
              {item.suggestion}
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">{item.explanation_en}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
