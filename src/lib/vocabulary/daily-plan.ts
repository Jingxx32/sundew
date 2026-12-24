/** Pure rules for a day of deck words and for one mixed lesson. No db imports, so node:test can load it. */

export type DailyWordLimits = {
  /** New words to start each day. */
  newPerDay: number;
  /** New and old words together, at most. */
  totalPerDay: number;
};

export const DEFAULT_DAILY_WORDS: DailyWordLimits = { newPerDay: 10, totalPerDay: 80 };
export const MAX_DAILY_WORDS: DailyWordLimits = { newPerDay: 50, totalPerDay: 300 };

export function isValidDailyWords({ newPerDay, totalPerDay }: DailyWordLimits): boolean {
  return (
    Number.isInteger(newPerDay) && newPerDay >= 0 && newPerDay <= MAX_DAILY_WORDS.newPerDay &&
    Number.isInteger(totalPerDay) && totalPerDay >= 1 && totalPerDay <= MAX_DAILY_WORDS.totalPerDay &&
    newPerDay <= totalPerDay
  );
}

export type WordCounts = { newWords: number; oldWords: number };

/** What is left to do today. New words keep their place under the limit; old words get the rest. */
export function planDay(
  limits: DailyWordLimits,
  day: { newDone: number; totalDone: number; newAvailable: number; due: number },
): WordCounts & { oldWordsLeftOver: number } {
  const room = Math.max(0, limits.totalPerDay - day.totalDone);
  const newWords = Math.min(Math.max(0, limits.newPerDay - day.newDone), room, day.newAvailable);
  const oldWords = Math.min(day.due, room - newWords);
  return { newWords, oldWords, oldWordsLeftOver: day.due - oldWords };
}

export const LESSON_WORDS = 15;
/** New words take several steps each, so a lesson has few of them. */
export const LESSON_NEW_WORDS = 5;

/** The next lesson's share of the day, with new words spread over the day's lessons. */
export function splitLesson({ newWords, oldWords }: WordCounts): WordCounts {
  const share = newWords === 0 ? 0 : Math.max(1, Math.round((LESSON_WORDS * newWords) / (newWords + oldWords)));
  const lessonNew = Math.min(newWords, share, LESSON_NEW_WORDS);
  return { newWords: lessonNew, oldWords: Math.min(oldWords, LESSON_WORDS - lessonNew) };
}

export type LessonStep<T> = { activity: "learn" | "review" | "check"; word: T };

/** New words spread evenly between old ones. Each new word is checked again after the next one is taught. */
export function mixLesson<T>(newWords: T[], oldWords: T[]): LessonStep<T>[] {
  const review = (word: T): LessonStep<T> => ({ activity: "review", word });
  if (newWords.length === 0) return oldWords.map(review);

  const steps: LessonStep<T>[] = [];
  newWords.forEach((word, i) => {
    const from = Math.ceil((oldWords.length * i) / newWords.length);
    const to = Math.ceil((oldWords.length * (i + 1)) / newWords.length);
    steps.push({ activity: "learn", word }, ...oldWords.slice(from, to).map(review));
    if (i > 0) steps.push({ activity: "check", word: newWords[i - 1] });
  });
  steps.push({ activity: "check", word: newWords[newWords.length - 1] });
  return steps;
}
