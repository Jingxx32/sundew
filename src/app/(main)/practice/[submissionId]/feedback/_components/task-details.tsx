import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/** The task the essay answers, folded to one line: the learner knows it, the feedback is what's new. */
export function TaskDetails({ label, preview, lang, children }: { label: string; preview: string; lang?: "fr"; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-border bg-surface shadow-card">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-2xl px-6 py-4 hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
        <span className="shrink-0 text-sm font-semibold">{label}</span>
        <span lang={lang} className="min-w-0 truncate text-sm text-muted-foreground group-open:hidden">{preview}</span>
      </summary>
      <div className="px-6 pb-6 pt-1">{children}</div>
    </details>
  );
}
