import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  return (
    <HomeCard title="Mistakes" href={`/tcf/review?skill=${skill}`}>
      <div className="grid flex-1 grid-cols-1 gap-3.5 px-7 pb-7 sm:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col justify-between gap-[18px] rounded-[18px] bg-danger-soft px-[22px] py-5">
          <div>
            <p className="text-sm font-semibold text-muted-foreground">To fix</p>
            <BigNumber className="mt-2.5 text-danger">{toFix}</BigNumber>
          </div>
          {/* Review mode also serves due notebook cards, so it stays open at zero. */}
          <Button asChild variant="strong" size="lg" className="self-start">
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
