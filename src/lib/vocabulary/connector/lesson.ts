import "server-only";

import type { CefrLevel } from "@/lib/cefr";
import { LESSON_WORDS, mixLesson, planDay, splitLesson, type LessonStep } from "../daily-plan";
import type { DeckStudyCard } from "../deck-card";
import { loadDeckDay, loadDeckOverview, loadLastStudiedLevel, loadStudyCards, type DeckDay } from "../deck-service";

export type Lesson = {
  level: CefrLevel;
  steps: LessonStep<DeckStudyCard>[];
  day: DeckDay;
  /** Due words of this level that do not fit in today's limit. */
  oldWordsLeftOver: number;
  dueInOtherLevels: { level: CefrLevel; due: number }[];
};

/**
 * The next lesson of one level: its share of today's plan, or the amounts the learner asked for.
 * Null when there is no level to go by.
 */
export async function loadLesson(
  userId: string,
  request: { level?: CefrLevel; newWords?: number; oldWords?: number },
): Promise<Lesson | null> {
  const level = request.level ?? (await loadLastStudiedLevel(userId));
  if (!level) return null;

  const [{ levels }, day] = await Promise.all([loadDeckOverview(userId), loadDeckDay(userId)]);
  const deck = levels.find((l) => l.level === level)!;
  const plan = planDay(day.limits, { ...day, newAvailable: deck.newCount, due: deck.due });
  const share = splitLesson(plan);
  const newWords = request.newWords ?? share.newWords;
  const oldWords = request.oldWords ?? Math.min(plan.oldWords, Math.max(0, LESSON_WORDS - newWords));

  const load = (mode: "learn" | "review", limit: number) =>
    limit > 0 ? loadStudyCards(userId, { level, mode, limit }) : Promise.resolve([]);
  const [newCards, oldCards] = await Promise.all([load("learn", newWords), load("review", oldWords)]);

  return {
    level,
    steps: mixLesson(newCards, oldCards),
    day,
    oldWordsLeftOver: plan.oldWordsLeftOver,
    dueInOtherLevels: levels.filter((l) => l.level !== level && l.due > 0).map((l) => ({ level: l.level, due: l.due })),
  };
}
