import { Pencil } from "lucide-react";
import type { TodayGoal } from "@/lib/actions/today";
import { levelBadgeStyle } from "@/lib/tcf/display";
import { BigNumber, HomeCard, StatTile } from "../../_components/home-card";

/** "Jan 12" from a YYYY-MM-DD date, independent of the server's zone. */
function shortDate(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(Date.UTC(year, month - 1, day)));
}

const GOAL_NUMBER = "text-[34px] @[400px]:text-[44px] xl:text-[46px]";

/** The study goal: TCF target and countdown, or the general direction and practice level. Editing opens Settings. */
export function GoalCard({ goal }: { goal: TodayGoal }) {
  return (
    <HomeCard title="Goal" href="/settings" actionIcon={Pencil} actionLabel="Edit goal">
      <div className="@container flex flex-1 flex-col">
        <div className="grid flex-1 grid-cols-1 gap-3 px-5 pb-6 @[340px]:grid-cols-2 sm:gap-3.5 sm:px-7 sm:pb-7 lg:px-5 xl:px-7">
          {goal.learningMode === "tcf" ? (
            <>
              <StatTile label="TCF target" className="px-4 py-4 @[400px]:px-5 @[400px]:py-5">
                {goal.targetClb !== null ? (
                  <>
                    <BigNumber className={GOAL_NUMBER}>
                      <span className="mr-1 text-[17px] font-bold tracking-normal text-muted-foreground @[400px]:text-[20px]">CLB</span>
                      {goal.targetClb}
                    </BigNumber>
                    {goal.targetCefr && (
                      <p className="mt-2.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                        <span>about</span>
                        <span
                          style={levelBadgeStyle(goal.targetCefr)}
                          className="inline-flex items-center rounded px-1.5 py-0.5 font-mono text-xs font-semibold"
                        >
                          {goal.targetCefr}
                        </span>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <BigNumber className={`${GOAL_NUMBER} text-subtle-foreground`}>–</BigNumber>
                    <p className="mt-2 text-sm text-muted-foreground">Not set yet</p>
                  </>
                )}
              </StatTile>
              <StatTile label="Days left" className="bg-accent-soft px-4 py-4 @[400px]:px-5 @[400px]:py-5">
                {goal.examState === "future" && goal.examDate && goal.daysLeft !== null ? (
                  <>
                    <BigNumber className={`${GOAL_NUMBER} text-accent`}>{goal.daysLeft}</BigNumber>
                    <p className="mt-2.5 text-sm font-medium text-muted-foreground">until {shortDate(goal.examDate)}</p>
                  </>
                ) : goal.examState === "today" ? (
                  <>
                    <BigNumber className="text-[30px] text-accent @[400px]:text-[38px]">Today</BigNumber>
                    <p className="mt-2.5 text-sm font-medium text-muted-foreground">Bonne chance</p>
                  </>
                ) : (
                  <>
                    <BigNumber className={`${GOAL_NUMBER} text-subtle-foreground`}>–</BigNumber>
                    <p className="mt-2 text-sm text-muted-foreground">{goal.examState === "past" ? "Set your next date" : "Set an exam date"}</p>
                  </>
                )}
              </StatTile>
            </>
          ) : (
            <>
              <StatTile label="Direction" className="px-4 py-4 @[400px]:px-5 @[400px]:py-5">
                <p className="text-lg font-bold leading-tight tracking-[-0.02em] @[400px]:text-2xl">General French</p>
              </StatTile>
              <StatTile label="Practice level" className="bg-accent-soft px-4 py-4 @[400px]:px-5 @[400px]:py-5">
                <BigNumber className={`${GOAL_NUMBER} text-accent`}>{goal.cefr}</BigNumber>
              </StatTile>
            </>
          )}
        </div>
      </div>
    </HomeCard>
  );
}
