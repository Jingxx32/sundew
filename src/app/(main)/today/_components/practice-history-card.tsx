import type { PracticeHistory } from "@/lib/actions/today";
import { hasPractice } from "@/lib/date/practice-calendar";
import { BigNumber, HomeCard, StatTile } from "../../_components/home-card";
import { PracticeHeatmap } from "./practice-heatmap";

/** Below this the grid is nearly blank, so the card waits. New guests start under it. */
const MIN_PRACTISED_DAYS = 5;

/** The last 12 weeks of practice, day by day. Never counts streaks or comments on empty days. */
export function PracticeHistoryCard({ history }: { history: PracticeHistory }) {
  const practisedDays = history.days.filter(hasPractice).length;
  if (practisedDays < MIN_PRACTISED_DAYS) return null;
  const questions = history.days.reduce((sum, day) => sum + (day.counts.question ?? 0), 0);

  return (
    <HomeCard
      title={<>Last 12 weeks <span className="font-medium text-subtle-foreground">·</span> <span className="font-medium text-muted-foreground">when you practised</span></>}
    >
      <div className="grid gap-6 px-6 pb-6 sm:px-7 sm:pb-7 lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-10">
        <PracticeHeatmap days={history.days} todayKey={history.todayKey} />
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-1">
          <StatTile label="TCF questions">
            <BigNumber>{questions}</BigNumber>
          </StatTile>
          <StatTile label="Days practised">
            <BigNumber>{practisedDays}</BigNumber>
          </StatTile>
        </div>
      </div>
    </HomeCard>
  );
}
