import { requirePageUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { getDueGapCards, type GapReviewCard } from "@/lib/actions/vocab-gaps";
import { getDueNotebookCards, type NotebookReviewCard } from "@/lib/actions/tcf-notebook";
import type { NotebookSkill } from "@/lib/tcf/notebook/skill";
import { ReviewSession } from "./_components/review-session";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Review session" };

export const dynamic = "force-dynamic";

/**
 * Open to guests. Without `skill`: due words, then due notebook cards (Today's review).
 * With `?skill=listening|reading`: that skill's notebook cards only (the Review page's tab).
 * Without TCF access the notebook is never read; only members get AI-generated questions.
 */
export default async function ReviewSessionPage({ searchParams }: { searchParams: Promise<{ skill?: string }> }) {
  const user = await requirePageUser();
  const { skill: raw } = await searchParams;
  const skill: NotebookSkill | undefined = raw === "listening" || raw === "reading" ? raw : undefined;
  const tcf = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const [words, notes] = await Promise.all([
    skill ? ([] as GapReviewCard[]) : getDueGapCards(),
    tcf === "none" ? ([] as NotebookReviewCard[]) : getDueNotebookCards(skill),
  ]);
  return (
    <div className="mx-auto max-w-2xl px-5 py-8 sm:px-8">
      <ReviewSession
        words={words}
        notes={notes}
        skill={skill}
        generateItems={tcf !== "none" && canUse(user.access, "tcf") === true && canUse(user.access, "ai") === true}
        backHref={skill ? `/review?skill=${skill}` : "/today"}
      />
    </div>
  );
}
