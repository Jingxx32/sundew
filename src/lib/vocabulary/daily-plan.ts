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

/** Words the learner saved in the notebook, on top of the new deck words. */
export const SAVED_WORDS_PER_DAY = 10;

export type WordCounts = { newWords: number; savedWords: number; oldWords: number };

/** What was done today, and what there is to study. */
export type DayState = {
  newDone: number;
  savedDone: number;
  totalDone: number;
  newAvailable: number;
  savedAvailable: number;
  due: number;
};

/** What is left to do today. New words keep their place under the limit, then saved words; old words get the rest. */
export function planDay(limits: DailyWordLimits, day: DayState): WordCounts & { oldWordsLeftOver: number } {
  const room = Math.max(0, limits.totalPerDay - day.totalDone);
  const newWords = Math.min(Math.max(0, limits.newPerDay - day.newDone), room, day.newAvailable);
  const savedWords = Math.min(Math.max(0, SAVED_WORDS_PER_DAY - day.savedDone), room - newWords, day.savedAvailable);
  const oldWords = Math.min(day.due, room - newWords - savedWords);
  return { newWords, savedWords, oldWords, oldWordsLeftOver: day.due - oldWords };
}

export const LESSON_WORDS = 15;
/** New and saved words take several steps each, so a lesson has few of them. */
export const LESSON_NEW_WORDS = 5;

/** The next lesson's share of the day, with new and saved words spread over the day's lessons. */
export function splitLesson({ newWords, savedWords, oldWords }: WordCounts): WordCounts {
  const toLearn = newWords + savedWords;
  if (toLearn === 0) return { newWords: 0, savedWords: 0, oldWords: Math.min(oldWords, LESSON_WORDS) };
  const share = Math.max(1, Math.round((LESSON_WORDS * toLearn) / (toLearn + oldWords)));
  const lessonToLearn = Math.min(toLearn, share, LESSON_NEW_WORDS);
  const lessonNew = Math.round((lessonToLearn * newWords) / toLearn);
  return {
    newWords: lessonNew,
    savedWords: lessonToLearn - lessonNew,
    oldWords: Math.min(oldWords, LESSON_WORDS - lessonToLearn),
  };
}

/**
 * The next lesson: its share of the day, or the amounts the learner asked for. An amount of new words
 * leaves saved words out and the other way round, unless both are given; "no saved words" keeps the new
 * ones. What is left out frees its places for old words, so a day of only review can fill the limit.
 */
export function planLesson(
  limits: DailyWordLimits,
  day: DayState,
  asked: Partial<WordCounts>,
): WordCounts & { oldWordsLeftOver: number } {
  const noNew = asked.newWords === 0 || (asked.newWords === undefined && (asked.savedWords ?? 0) > 0);
  const noSaved = asked.savedWords === 0 || (asked.savedWords === undefined && asked.newWords !== undefined);
  const plan = planDay(limits, {
    ...day,
    newAvailable: noNew ? 0 : day.newAvailable,
    savedAvailable: noSaved ? 0 : day.savedAvailable,
  });
  const share = splitLesson(plan);
  const newWords = asked.newWords ?? share.newWords;
  const savedWords = asked.savedWords ?? share.savedWords;
  const oldWords = asked.oldWords ?? Math.min(plan.oldWords, Math.max(0, LESSON_WORDS - newWords - savedWords));
  return { newWords, savedWords, oldWords, oldWordsLeftOver: plan.oldWordsLeftOver };
}

export type LessonStep<T> = { activity: "learn" | "review" | "check"; word: T };

/**
 * New and saved words take turns, spread evenly between old ones. Each of them is checked again
 * after the next one is taught.
 */
export function mixLesson<T>(newWords: T[], savedWords: T[], oldWords: T[]): LessonStep<T>[] {
  const review = (word: T): LessonStep<T> => ({ activity: "review", word });
  const toLearn = Array.from({ length: Math.max(newWords.length, savedWords.length) }, (_, i) => [
    ...newWords.slice(i, i + 1),
    ...savedWords.slice(i, i + 1),
  ]).flat();
  if (toLearn.length === 0) return oldWords.map(review);

  const steps: LessonStep<T>[] = [];
  toLearn.forEach((word, i) => {
    const from = Math.ceil((oldWords.length * i) / toLearn.length);
    const to = Math.ceil((oldWords.length * (i + 1)) / toLearn.length);
    steps.push({ activity: "learn", word }, ...oldWords.slice(from, to).map(review));
    if (i > 0) steps.push({ activity: "check", word: toLearn[i - 1] });
  });
  steps.push({ activity: "check", word: toLearn[toLearn.length - 1] });
  return steps;
}
