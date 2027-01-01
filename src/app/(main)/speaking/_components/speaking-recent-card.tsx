import Link from "next/link";
import { ArrowRight, Mic } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import type { SpeakingRecentItem } from "@/lib/actions/tcf-speaking";
import { markLabel, nclcLabel } from "@/lib/tcf-speaking/rating";
import { HomeCard } from "../../_components/home-card";

const KIND: Record<SpeakingRecentItem["mode"], string> = {
  simulation: "Simulation",
  script_practice: "Pronunciation",
  chat_practice: "With Claude",
  mock_exam: "With Claude",
};
const TILE = "group flex h-full flex-col justify-between rounded-[18px] bg-surface-muted p-5";

function hrefFor(item: SpeakingRecentItem): string | null {
  if (item.mode === "simulation") return `/speaking/sessions/${item.id}`;
  if (item.mode === "chat_practice") return `/speaking/practice/${item.id}`;
  if (item.mode === "mock_exam") return `/speaking/exams/${item.id}`;
  return item.promptId ? `/speaking/${item.promptId}/script` : null;
}

function statusLabel(item: SpeakingRecentItem): string {
  if (item.status === "active") return "In progress";
  if (item.mode === "mock_exam") return item.mark === null ? "No overall mark" : `${item.mark}/20 · ${nclcLabel(item.mark)}`;
  if (item.mark !== null) return markLabel(item.mark);
  if (item.goals) return `${item.goals.met} of ${item.goals.total} goals`;
  if (item.mode === "script_practice" && item.status === "completed" && item.overall !== null) return `Score ${item.overall}`;
  return "Open";
}

/** The learner's latest speaking sessions of every kind together. */
export function SpeakingRecentCard({ items, timeZone }: { items: SpeakingRecentItem[]; timeZone: string }) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, month: "short", day: "numeric" });
  return (
    <HomeCard title="Recent practice">
      <div className="@container flex-1 px-6 pb-6 sm:px-7 sm:pb-7">
        {items.length === 0 ? (
          <EmptyState tone="none" icon={<Mic className="h-6 w-6" />} title="No practice yet">
            A practice shows up here once you finish it.
          </EmptyState>
        ) : (
          <ul className="grid gap-3.5 @xl:grid-cols-2">
            {items.map((item) => {
              const href = hrefFor(item);
              const body = (
                <>
                  <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                    {item.title}
                  </span>
                  <span className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-medium">
                      {KIND[item.mode]} · {date.format(item.startedAt)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-accent">
                      {statusLabel(item)}
                      {href && <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={item.id}>
                  {href ? (
                    <Link
                      href={href}
                      className={`${TILE} transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40`}
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className={TILE}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </HomeCard>
  );
}
