import type { VocabDeckStatus } from "@/lib/db/schema";
import { countPracticeByDay } from "@/lib/date/practice-calendar";
import { calendarDayDifference, zonedDateKey } from "@/lib/date/time-zone";

/** Pure rules for showing progress on deck words. No db imports, so node:test and the browser can load it. */

export const WORD_STAGES = ["justLearned", "settling", "mastered", "alreadyKnew"] as const;
export type WordStage = (typeof WORD_STAGES)[number];
export type StageCounts = Record<WordStage, number>;

const SETTLING_DAYS = 7;
const DAY_MS = 86_400_000;

/** Days from the last rating to the next one. Words come due at the start of a day, so a part day counts as one. */
export function intervalDays(lastReviewedAt: Date | null, dueAt: Date | null): number {
  if (!lastReviewedAt || !dueAt) return 0;
  return Math.max(0, Math.ceil((dueAt.getTime() - lastReviewedAt.getTime()) / DAY_MS));
}

type StartedWord = { status: VocabDeckStatus; reviewCount: number; intervalDays: number };

/** "Known" on the first rating, or ticked off in the list, means the learner never studied the word here. */
export function wordStage(word: StartedWord): WordStage {
  if (word.status === "known") return word.reviewCount > 1 ? "mastered" : "alreadyKnew";
  if (word.status === "mastered") return "mastered";
  return word.intervalDays >= SETTLING_DAYS ? "settling" : "justLearned";
}

export function noStages(): StageCounts {
  return { justLearned: 0, settling: 0, mastered: 0, alreadyKnew: 0 };
}

export function startedCount(stages: StageCounts): number {
  return WORD_STAGES.reduce((sum, stage) => sum + stages[stage], 0);
}

export type LearnedDay = { dateKey: string; total: number };

/** Words learned so far at the end of each local day, from the first word to today. */
export function learnedByDay(startedAt: Date[], todayKey: string, timeZone: string): LearnedDay[] {
  if (startedAt.length === 0) return [];
  const first = startedAt.reduce((a, b) => (b < a ? b : a));
  const fromKey = zonedDateKey(first, timeZone);
  const rows = startedAt.map((at) => ({ kind: "word" as const, at }));
  let total = 0;
  return countPracticeByDay(rows, fromKey, calendarDayDifference(fromKey, todayKey) + 1, timeZone).map((day) => {
    total += day.counts.word ?? 0;
    return { dateKey: day.dateKey, total };
  });
}
