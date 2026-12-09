import { Pencil } from "lucide-react";
import type { TodayGoal } from "@/lib/actions/today";
import { BigNumber, HomeCard, StatTile } from "../../_components/home-card";

/** "Jan 12" from a YYYY-MM-DD date, independent of the server's zone. */
function shortDate(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** The study goal: TCF target and countdown, or the general direction and practice level. Editing opens Settings. */
export function GoalCard({ goal }: { goal: TodayGoal }) {
  return (
    <HomeCard title="Goal" href="/settings" actionIcon={Pencil} actionLabel="Edit goal">
      <div className="grid flex-1 grid-cols-2 gap-3.5 px-7 pb-7">
        {goal.learningMode === "tcf" ? (
          <>
            <StatTile label="TCF target">
              {goal.targetClb !== null ? (
                <>
                  <BigNumber>
                    <span className="mr-1 text-[22px] font-bold tracking-normal text-muted-foreground">CLB</span>
                    {goal.targetClb}
                  </BigNumber>
                  {goal.targetCefr && <p className="mt-2 text-sm text-muted-foreground">about {goal.targetCefr}</p>}
                </>
              ) : (
                <>
                  <BigNumber className="text-subtle-foreground">–</BigNumber>
                  <p className="mt-2 text-sm text-muted-foreground">Not set yet</p>
                </>
              )}
            </StatTile>
            <StatTile label="Days left" className="bg-accent-soft">
              {goal.examState === "future" && goal.examDate && goal.daysLeft !== null ? (
                <>
                  <BigNumber className="text-accent">{goal.daysLeft}</BigNumber>
                  <p className="mt-2 text-sm text-muted-foreground">until {shortDate(goal.examDate)}</p>
                </>
              ) : goal.examState === "today" ? (
                <>
                  <BigNumber className="text-[40px] text-accent">Today</BigNumber>
                  <p className="mt-2 text-sm text-muted-foreground">Bonne chance</p>
                </>
              ) : (
                <>
                  <BigNumber className="text-subtle-foreground">–</BigNumber>
                  <p className="mt-2 text-sm text-muted-foreground">{goal.examState === "past" ? "Set your next date" : "Set an exam date"}</p>
                </>
              )}
            </StatTile>
          </>
        ) : (
          <>
            <StatTile label="Direction">
              <p className="text-2xl font-bold leading-tight tracking-[-0.02em]">General French</p>
            </StatTile>
            <StatTile label="Practice level" className="bg-accent-soft">
              <BigNumber className="text-accent">{goal.cefr}</BigNumber>
            </StatTile>
          </>
        )}
      </div>
    </HomeCard>
  );
}
