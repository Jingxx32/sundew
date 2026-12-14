import Link from "next/link";
import { ArrowRight, Eye } from "lucide-react";
import { InviteDisclosure } from "@/components/invite-disclosure";
import { listRecentSubmissions } from "@/lib/actions/tasks";
import { FEATURES, type FeatureKey } from "@/lib/access/features";
import { guestTcfSampleEnabled } from "@/lib/access/tcf-scope";
import { simulationEnabled } from "@/lib/speaking/operations";

const DESCRIPTIONS: Record<FeatureKey, string> = {
  tcf: "Timed listening and reading questions from the TCF Canada bank, with explanations and a review queue.",
  speaking: "Read-aloud practice with pronunciation scoring.",
  quiz: "Import your own quizzes and podcast cloze dictations, then drill them.",
  writing: "Write a response and get structured feedback that feeds your error profile.",
  microDrill: "Short drills generated from your own mistakes.",
  upload: "Add your own French texts and read them with look-ups.",
  lookup: "Look up any word in your own texts.",
  enrich: "Full dictionary entries with conjugations and usage notes.",
  notebook: "Keep what you learn from the tutor and the dictionary as notebook entries that come back as quizzes.",
  ai: "Structured writing feedback, pronunciation scoring and the Task 2 simulation run on paid AI and speech services.",
};

type Showcase = { does: string[]; tryInstead: { label: string; href: string } };

/** What a guest gets on the three page-gated features; `sampleFeedback` links a guest's own sample submission. */
function showcase(feature: FeatureKey, sampleFeedback: string, task2: boolean): Showcase | null {
  switch (feature) {
    case "tcf":
      return {
        does: [
          "3,000+ listening and reading questions by CEFR level",
          "Drill and timed-exam modes, with worked explanations on a growing set of questions",
          "Wrong or unsure answers flow into a review center",
        ],
        tryInstead: { label: "Try the original sample question", href: "/#try-demo" },
      };
    case "ai":
      return {
        // The Task 2 simulation is a flagged pilot; only mention it while it is on.
        does: [
          "Writing feedback that classifies every error",
          "Pronunciation scoring by Azure Speech",
          ...(task2 ? ["A timed TCF Task 2 simulation"] : []),
        ],
        tryInstead: { label: "See AI writing feedback", href: sampleFeedback },
      };
    case "quiz":
      return {
        does: [
          "Import exam PDFs or podcasts; AI structures them into questions",
          "Podcast cloze dictation",
          "Auto-grading with attempt history",
        ],
        tryInstead: { label: "Try a conjugation drill", href: "/conjugation" },
      };
    default:
      return null;
  }
}

/** Shown to guests instead of a members-only page: what the feature is, why it's held back, what to try now. */
export async function FeaturePreview({ feature }: { feature: FeatureKey }) {
  const [sample] = feature === "ai" ? await listRecentSubmissions(1, { gradedOnly: true }) : [];
  const task2 = simulationEnabled();
  const extra = showcase(feature, sample ? `/practice/${sample.id}/feedback` : "/practice", task2);
  const description = DESCRIPTIONS[feature];
  // The TCF reason offers the free tests, which is only true while the guest sample is on.
  const reason = feature === "tcf" && !guestTcfSampleEnabled()
    ? "The question bank is available to members only."
    : FEATURES[feature].memberReason;

  return (
    <div className="mx-auto max-w-xl px-5 py-12 sm:px-8 sm:py-16">
      <section className="rounded-2xl bg-surface p-6 shadow-card sm:p-8">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-blue text-accent">
          <Eye className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-accent">Preview</p>
        <h1 className="mt-2 text-[28px] font-bold tracking-[-0.025em]">{FEATURES[feature].label}</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>

        {extra && (
          <>
            <h2 className="mt-6 text-sm font-semibold">What it does</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
              {extra.does.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </>
        )}

        <h2 className="mt-6 text-sm font-semibold">Why it&apos;s not in the guest tour</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{reason}</p>

        {extra && (
          <Link href={extra.tryInstead.href} className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
            {extra.tryInstead.label}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}

        <div className="mt-8 border-t border-border pt-5">
          <InviteDisclosure next="/login?callbackURL=%2Ftoday" />
        </div>
      </section>
    </div>
  );
}
