export const dynamic = "force-dynamic";

import Link from "next/link";
import { getStudyGoal } from "@/lib/actions/settings";
import { getSpeakingHome } from "@/lib/actions/tcf-speaking";
import { bankHref } from "@/lib/tcf-speaking/bank-url";
import { formatMonth } from "@/lib/tcf-writing/constants";
import { hasConnector } from "@/lib/vocabulary/connector/auth";
import { BigNumber, HomeCard, StatTile } from "../_components/home-card";
import { SpeakingTaskPracticeCard } from "./_components/speaking-task-practice-card";
import { SpeakingRecentCard } from "./_components/speaking-recent-card";
import { ClaudePracticeStrip } from "./_components/claude-practice-strip";
import { pageGate } from "@/lib/access/page-gate";
import { requirePageUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { MembersOnlyNote } from "@/components/members-only-note";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Speaking" };

export default async function SpeakingPage() {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const [home, user, { timeZone }] = await Promise.all([getSpeakingHome(), requirePageUser(), getStudyGoal()]);
  const aiLocked = canUse(user.access, "ai") !== true;
  const totalPrompts = home.taches.reduce((sum, t) => sum + t.total, 0);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header>
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Speaking</h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          {totalPrompts > 0
            ? `Expression orale · ${totalPrompts} prompts · ${home.setsTotal} exam sets`
            : "Expression orale · Rehearse the exam interaction and refine your delivery"}
        </p>
      </header>

      <div className="mt-9 space-y-5">
        <div>
          <SpeakingTaskPracticeCard
            taches={home.taches}
            tache1PromptId={home.tache1PromptId}
            quickStartTaskId={home.quickStartTaskId}
          />
          {aiLocked && <MembersOnlyNote feature="ai" className="mt-3" />}
        </div>

        {hasConnector(user.id) && <ClaudePracticeStrip />}

        <div className="grid gap-5 lg:grid-cols-2">
          <HomeCard title="Exam sets" href={bankHref({ tab: "sets" })} actionLabel="Browse exam sets">
            <div className="grid flex-1 grid-cols-1 gap-3.5 px-7 pb-7 sm:grid-cols-2">
              <StatTile label="Past exam sets">
                <BigNumber>{home.setsTotal > 0 ? home.setsTotal : "—"}</BigNumber>
                <p className="mt-2 text-sm text-muted-foreground">Tâche 2 and 3</p>
              </StatTile>
              {home.newestMonth && (
                <Link
                  href={bankHref({ tab: "sets", month: home.newestMonth.month })}
                  className="group rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <StatTile label="Newest month" className="h-full transition-colors group-hover:bg-surface-blue">
                    <p className="text-[28px] font-extrabold leading-[1.1] tracking-[-0.02em]">{formatMonth(home.newestMonth.month)}</p>
                    <p className="mt-2 text-sm tabular-nums text-muted-foreground">
                      {home.newestMonth.sets} {home.newestMonth.sets === 1 ? "set" : "sets"}
                    </p>
                  </StatTile>
                </Link>
              )}
            </div>
          </HomeCard>
          <SpeakingRecentCard items={home.recent} timeZone={timeZone} />
        </div>
      </div>
    </div>
  );
}
