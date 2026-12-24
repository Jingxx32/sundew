import { addCalendarDays, zonedStartOfDay } from "./time-zone";

export type PracticeKind = "question" | "word" | "note" | "conjugation" | "writing" | "speaking";
export type PracticeDay = { dateKey: string; counts: Partial<Record<PracticeKind, number>> };

const DAY_MS = 86_400_000;

/** Practice counts for `dayCount` local days from `fromKey`, empty days included. Rows outside the range are ignored. */
export function countPracticeByDay(
  rows: { kind: PracticeKind; at: Date }[],
  fromKey: string,
  dayCount: number,
  timeZone: string,
): PracticeDay[] {
  const days: PracticeDay[] = Array.from({ length: dayCount }, (_, i) => ({ dateKey: addCalendarDays(fromKey, i), counts: {} }));
  // One more boundary than days, so the last day has an end.
  const starts = Array.from({ length: dayCount + 1 }, (_, i) => zonedStartOfDay(addCalendarDays(fromKey, i), timeZone).getTime());

  for (const { kind, at } of rows) {
    const time = at.getTime();
    if (time < starts[0] || time >= starts[dayCount]) continue;
    // Days are 23–25 h long around clock changes, so the estimate can be one day off.
    let i = Math.min(dayCount - 1, Math.floor((time - starts[0]) / DAY_MS));
    while (time < starts[i]) i--;
    while (time >= starts[i + 1]) i++;
    days[i].counts[kind] = (days[i].counts[kind] ?? 0) + 1;
  }
  return days;
}

export function hasPractice(day: PracticeDay): boolean {
  return Object.keys(day.counts).length > 0;
}

/** Heatmap shade, by TCF questions answered. A day with only other practice gets the lightest one. */
export function practiceLevel(day: PracticeDay): 0 | 1 | 2 | 3 | 4 {
  const questions = day.counts.question ?? 0;
  if (questions >= 20) return 4;
  if (questions >= 10) return 3;
  if (questions >= 5) return 2;
  return hasPractice(day) ? 1 : 0;
}
