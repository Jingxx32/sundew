"use client";

import { Fragment, useState } from "react";
import { hasPractice, practiceLevel, type PracticeDay, type PracticeKind } from "@/lib/date/practice-calendar";
import { cn } from "@/lib/utils";

const SHADES = ["bg-surface-muted", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"];
const LEGEND = ["1–4 or other practice", "5–9", "10–19", "20+"];
const ROW_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];
const ARROW_STEPS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

/** In the order the day's line lists them: [one, many]. */
const KIND_LABELS: Record<PracticeKind, [string, string]> = {
  question: ["TCF question", "TCF questions"],
  word: ["word review", "word reviews"],
  note: ["notebook card", "notebook cards"],
  conjugation: ["conjugation answer", "conjugation answers"],
  writing: ["piece written", "pieces written"],
  speaking: ["speaking session", "speaking sessions"],
};

/** A date key in fixed English and UTC, so the server and the browser render the same text. */
function formatDay(dateKey: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(`${dateKey}T00:00:00Z`));
}

function describe(day: PracticeDay): string {
  const parts = (Object.keys(KIND_LABELS) as PracticeKind[]).flatMap((kind) => {
    const n = day.counts[kind] ?? 0;
    return n > 0 ? [`${n} ${KIND_LABELS[kind][n === 1 ? 0 : 1]}`] : [];
  });
  return parts.length > 0 ? parts.join(" · ") : "No practice";
}

/** One column per week, Monday first. The line below reads out the pointed-at day, or the latest one with practice. */
export function PracticeHeatmap({ days, todayKey }: { days: PracticeDay[]; todayKey: string }) {
  const todayIndex = days.findIndex((day) => day.dateKey === todayKey);
  const [selected, setSelected] = useState(() => Math.max(0, days.findLastIndex(hasPractice)));
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

  return (
    <div>
      <div
        role="group"
        aria-label={`Practice by day over the last ${weeks.length} weeks. Use the arrow keys to read a day.`}
        tabIndex={0}
        onKeyDown={(event) => {
          const step = ARROW_STEPS[event.key];
          if (!step) return;
          event.preventDefault();
          setSelected((current) => (current + step >= 0 && current + step <= todayIndex ? current + step : current));
        }}
        className="grid grid-flow-col grid-cols-[auto_repeat(12,minmax(0,1fr))] grid-rows-[auto_repeat(7,auto)] gap-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-4"
      >
        <span />
        {ROW_LABELS.map((label, i) => (
          <span key={i} className="flex items-center pr-2 text-xs text-muted-foreground" aria-hidden="true">
            {label}
          </span>
        ))}
        {weeks.map((week, w) => {
          const month = formatDay(week[0].dateKey, { month: "short" });
          const showMonth = w === 0 || month !== formatDay(weeks[w - 1][0].dateKey, { month: "short" });
          return (
            <Fragment key={week[0].dateKey}>
              <span className="h-5 whitespace-nowrap text-xs text-muted-foreground" aria-hidden="true">
                {showMonth && month}
              </span>
              {week.map((day, d) => {
                const index = w * 7 + d;
                if (index > todayIndex) return <span key={day.dateKey} />;
                return (
                  <span
                    key={day.dateKey}
                    onPointerEnter={() => setSelected(index)}
                    className={cn(
                      "aspect-square rounded-[5px]",
                      SHADES[practiceLevel(day)],
                      index === selected && "ring-2 ring-foreground ring-offset-1 ring-offset-surface",
                    )}
                  />
                );
              })}
            </Fragment>
          );
        })}
      </div>

      <p className="mt-4 text-[15px]" aria-live="polite">
        <span className="font-semibold">{formatDay(days[selected].dateKey, { weekday: "short", month: "short", day: "numeric" })}</span>
        <span className="text-muted-foreground"> · {describe(days[selected])}</span>
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground">
        <span>TCF questions</span>
        {LEGEND.map((label, i) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className={cn("h-3 w-3 rounded-[3px]", SHADES[i + 1])} aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
