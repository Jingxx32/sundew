/** TCF Canada Expression écrite: the three tasks, their word ranges and the exam's fixed copy. */
export type Tache = 1 | 2 | 3;

export const TACHES: readonly Tache[] = [1, 2, 3];

export const TACHE_RULES: Record<
  Tache,
  { kind: "Message" | "Article" | "Opinion"; minWords: number; maxWords: number; hint: string }
> = {
  1: { kind: "Message", minWords: 60, maxWords: 120, hint: "An email or note to someone" },
  2: { kind: "Article", minWords: 120, maxWords: 150, hint: "Tell an experience on a blog or forum" },
  3: { kind: "Opinion", minWords: 120, maxWords: 180, hint: "Sum up two documents, then argue" },
};

export const WRITING_EXAM_SECONDS = 3600;

export const TACHE3_INSTRUCTION =
  "Sum up the two viewpoints (40–60 words), then give your own opinion (80–120 words).";

export const SCORE_LABEL = "Estimated by AI — not an official score";

/** Three feedback calls and one set-score call. */
export const EXAM_AI_CALLS = 4;

export function isTache(value: unknown): value is Tache {
  return value === 1 || value === 2 || value === 3;
}

/** "2026-12" → "December 2026". */
export function formatMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
