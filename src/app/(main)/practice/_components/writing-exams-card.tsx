import { formatMonth } from "@/lib/tcf-writing/constants";
import { BigNumber, HomeCard, StatTile } from "../../_components/home-card";

const shortDate = (date: Date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function WritingExamsCard({
  setsTotal,
  setsCompleted,
  newestMonth,
  lastResult,
}: {
  setsTotal: number;
  setsCompleted: number;
  newestMonth: string | null;
  lastResult: { score: number; nclc: number | null; finishedAt: Date } | null;
}) {
  return (
    <HomeCard title="Mock exams" href="/practice/exams">
      <div className="grid flex-1 grid-cols-1 items-start gap-3.5 px-7 pb-7 sm:grid-cols-2">
        <StatTile label="Sets completed">
          <BigNumber>
            {setsCompleted} <small className="text-[22px] font-bold tracking-normal text-subtle-foreground">/ {setsTotal}</small>
          </BigNumber>
          {newestMonth && <p className="mt-2 text-sm text-muted-foreground">Newest: {formatMonth(newestMonth)}</p>}
        </StatTile>
        <StatTile label="Last result">
          {lastResult ? (
            <>
              <BigNumber>
                {lastResult.score} <small className="text-[22px] font-bold tracking-normal text-subtle-foreground">/ 20</small>
              </BigNumber>
              <p className="mt-2 text-sm text-muted-foreground">
                {lastResult.nclc !== null ? `NCLC ${lastResult.nclc}` : "Below NCLC 4"} · {shortDate(lastResult.finishedAt)}
              </p>
            </>
          ) : (
            <>
              <BigNumber>—</BigNumber>
              <p className="mt-2 text-sm text-muted-foreground">No full set finished yet</p>
            </>
          )}
        </StatTile>
      </div>
    </HomeCard>
  );
}
