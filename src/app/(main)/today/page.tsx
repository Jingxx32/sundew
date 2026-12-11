export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { getTodayOverview, getWeekRecord } from "@/lib/actions/today";
import { requirePageUser } from "@/lib/auth/session";
import { GoalCard } from "./_components/goal-card";
import { GuestStartHere } from "./_components/guest-start-here";
import { ReviewGoalCard } from "./_components/review-goal-card";
import { SkillCards } from "./_components/skill-cards";
import { WeekRecordCard } from "./_components/week-record-card";

export const metadata: Metadata = { title: "Today" };

/** The daily home, laid out like the skill homes: review goal, exam goal, skills, this week's record. */
export default async function TodayPage() {
  const [overview, week, user] = await Promise.all([getTodayOverview(), getWeekRecord(), requirePageUser()]);
  const formattedDate = new Intl.DateTimeFormat("en-CA", { timeZone: overview.timeZone, weekday: "long", month: "long", day: "numeric" }).format(new Date());

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header>
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Today</h1>
        <p className="mt-2.5 text-lg text-muted-foreground">{formattedDate}</p>
      </header>

      <div className="mt-9 space-y-6">
        {user.access === "guest" && <GuestStartHere />}
        <div className="grid gap-5 lg:grid-cols-[1.8fr_1fr]">
          <ReviewGoalCard review={overview.review} />
          <GoalCard goal={overview.goal} />
        </div>
        <SkillCards skills={overview.skills} timeZone={overview.timeZone} />
        <WeekRecordCard week={week} />
      </div>
    </div>
  );
}
