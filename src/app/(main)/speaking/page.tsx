export const dynamic = "force-dynamic";

import { getStudyGoal } from "@/lib/actions/settings";
import { getSpeakingHome } from "@/lib/actions/tcf-speaking";
import { simulationEnabled } from "@/lib/speaking/operations";
import { formatMonth } from "@/lib/tcf-writing/constants";
import { BigNumber, HomeCard, StatTile } from "../_components/home-card";
import { SpeakingTaskPracticeCard } from "./_components/speaking-task-practice-card";
import { SpeakingRecentCard } from "./_components/speaking-recent-card";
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
            canSimulate={!aiLocked && simulationEnabled()}
          />
          {aiLocked && <MembersOnlyNote feature="ai" className="mt-3" />}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <HomeCard title="Exam sets" href="/speaking/bank?tab=sets" actionLabel="Browse exam sets">
            <div className="grid flex-1 grid-cols-1 items-start gap-3.5 px-7 pb-7">
              <StatTile label="Past exam sets">
                <BigNumber>{home.setsTotal > 0 ? home.setsTotal : "—"}</BigNumber>
                {home.newestMonth && (
                  <p className="mt-2 text-sm text-muted-foreground">Newest: {formatMonth(home.newestMonth)}</p>
                )}
              </StatTile>
            </div>
          </HomeCard>
          <SpeakingRecentCard items={home.recent} timeZone={timeZone} />
        </div>
      </div>
    </div>
  );
}
