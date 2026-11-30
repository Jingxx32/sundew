import type { TcfSetProgress, TcfSetWithCounts } from "@/lib/actions/tcf";
import { BigNumber, HomeCard, StatTile } from "./home-card";

const shortDate = (date: Date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function MockExamsCard({
  skill,
  sets,
  bySet,
}: {
  skill: "listening" | "reading";
  sets: TcfSetWithCounts[];
  bySet: Record<string, TcfSetProgress>;
}) {
  const completed = sets.filter((set) => (bySet[set.id]?.examRuns ?? 0) > 0).length;
  const free = sets.filter((set) => set.free).length;
  const latest = sets
    .flatMap((set) => {
      const exam = bySet[set.id]?.lastExam;
      return exam ? [{ label: set.label, ...exam }] : [];
    })
    .sort((a, b) => b.answeredAt.getTime() - a.answeredAt.getTime())[0];

  return (
    <HomeCard title="Mock exams" href={`/${skill}/exams`}>
      <div className="grid flex-1 grid-cols-1 gap-3.5 px-7 pb-7 sm:grid-cols-2">
        <StatTile label="Tests completed">
          <BigNumber>
            {completed} <small className="text-[22px] font-bold tracking-normal text-subtle-foreground">/ {sets.length}</small>
          </BigNumber>
          <p className="mt-2 text-sm text-muted-foreground">
            {free} free · {sets.length - free} member
          </p>
        </StatTile>
        <StatTile label="Last score">
          {latest ? (
            <>
              <BigNumber>
                {latest.score} <small className="text-[22px] font-bold tracking-normal text-subtle-foreground">/ {latest.total}</small>
              </BigNumber>
              <p className="mt-2 text-sm text-muted-foreground">
                Test {latest.label} · {shortDate(latest.answeredAt)}
              </p>
            </>
          ) : (
            <>
              <BigNumber>—</BigNumber>
              <p className="mt-2 text-sm text-muted-foreground">No full test finished yet</p>
            </>
          )}
        </StatTile>
      </div>
    </HomeCard>
  );
}
