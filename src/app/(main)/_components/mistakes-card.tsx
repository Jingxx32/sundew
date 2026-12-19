import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BigNumber, HomeCard, StatTile } from "./home-card";

export function MistakesCard({
  skill,
  toFix,
  mastered,
}: {
  skill: "listening" | "reading";
  toFix: number;
  mastered: number;
}) {
  const hasMistakes = toFix > 0;
  return (
    <HomeCard title="Mistakes" href={`/tcf/review?skill=${skill}`} actionLabel="Browse mistake queue">
      <div className="grid flex-1 grid-cols-1 gap-3.5 px-5 pb-6 sm:grid-cols-[1.3fr_1fr] sm:px-7 sm:pb-7">
        <div
          className={cn(
            "flex flex-col justify-between gap-[18px] rounded-[18px] px-[22px] py-5",
            hasMistakes ? "bg-danger-soft" : "bg-surface-muted",
          )}
        >
          <div>
            <p className="text-sm font-semibold text-muted-foreground">To fix</p>
            <BigNumber className={cn("mt-2.5", hasMistakes ? "text-danger" : "text-subtle-foreground")}>
              {toFix}
            </BigNumber>
          </div>
          {/* Review mode also serves due notebook cards, so it stays open at zero. */}
          <Button asChild variant={hasMistakes ? "strong" : "outline"} size="lg" className="self-start">
            <Link href={`/review?skill=${skill}`}>
              Review mode
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <StatTile label="Mastered">
          <BigNumber className="text-success">{mastered}</BigNumber>
        </StatTile>
      </div>
    </HomeCard>
  );
}
