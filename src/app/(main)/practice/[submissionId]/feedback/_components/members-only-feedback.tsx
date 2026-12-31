import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { MembersOnlyNote } from "@/components/members-only-note";

/** In place of the feedback panel for writing saved without AI (a guest). */
export function MembersOnlyFeedback({ sampleHref }: { sampleHref: string | null }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-blue text-accent">
        <Sparkles className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="mt-5 text-lg font-semibold">AI feedback is for members</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Your writing is saved. Members get every error classified into their learner profile.
      </p>
      <div className="mt-5 flex flex-col items-start gap-2">
        {sampleHref && (
          <Link href={sampleHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
            See sample feedback
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
        <Link href="/practice" className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
          Write another
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
      <MembersOnlyNote feature="ai" className="mt-5" />
    </section>
  );
}
