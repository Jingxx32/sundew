"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LearnedDay } from "@/lib/vocabulary/deck-progress";

/** A date key in fixed English and UTC, so the server and the browser render the same text. */
function formatDay(dateKey: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${dateKey}T00:00:00Z`));
}

function DayTooltip({ active, payload }: { active?: boolean; payload?: { payload: LearnedDay }[] }) {
  if (!active || !payload?.length) return null;
  const { dateKey, total } = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs tabular-nums shadow-sm">
      <span className="font-medium text-foreground">{formatDay(dateKey)}</span>
      <span className="text-muted-foreground"> · {total.toLocaleString()} {total === 1 ? "word" : "words"}</span>
    </div>
  );
}

/** Words learned so far, day by day. */
export function LearnedChart({ days }: { days: LearnedDay[] }) {
  return (
    <div className="h-32">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={days} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <XAxis
            dataKey="dateKey"
            ticks={[days[0].dateKey, days[days.length - 1].dateKey]}
            interval="preserveStartEnd"
            tickFormatter={formatDay}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            padding={{ left: 16, right: 16 }}
          />
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip content={<DayTooltip />} cursor={{ stroke: "var(--border)" }} />
          <Area
            type="linear"
            dataKey="total"
            stroke="var(--accent)"
            strokeWidth={2}
            fill="var(--accent-soft)"
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
