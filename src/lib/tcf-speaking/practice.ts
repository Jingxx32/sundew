import type { SpeakingTache } from "./constants";
import { LEVEL_BANDS, levelLabel, type CriteriaReview, type SpeakingLevel } from "./rating";

/**
 * Untimed speaking practice with Claude (the connector at `/api/mcp`), one Tâche or a mock exam:
 * its goals and themes, what is saved of it, and which prompt comes next. Pure: no database access.
 */

export type PracticeGoalCode =
  | "five_questions"
  | "follow_ups"
  | "open_close"
  | "position"
  | "two_arguments"
  | "objection"
  | "closing";

/** In display order. What each goal takes is in the description of `get_speaking_task`. Tâche 1 has none. */
export const PRACTICE_GOALS: Record<SpeakingTache, readonly { code: PracticeGoalCode; label: string }[]> = {
  1: [],
  2: [
    { code: "five_questions", label: "Five questions" },
    { code: "follow_ups", label: "Two follow-ups" },
    { code: "open_close", label: "Opening and closing" },
  ],
  3: [
    { code: "position", label: "Clear position" },
    { code: "two_arguments", label: "Two arguments with examples" },
    { code: "objection", label: "An objection answered" },
    { code: "closing", label: "Closing sentence" },
  ],
};

export const PRACTICE_GOAL_CODES = [
  "five_questions",
  "follow_ups",
  "open_close",
  "position",
  "two_arguments",
  "objection",
  "closing",
] as const satisfies readonly PracticeGoalCode[];

export type PracticeCorrection = { said: string; better: string; why: string };

/** What is said about a whole practice or mock exam. `criteria` is null when nothing was rated. */
export type PracticeReview = { criteria: CriteriaReview | null; corrections: PracticeCorrection[]; summary: string };

/** `speaking_sessions.report` of a `chat_practice` session: one Tâche. */
export type ChatPracticeReport = {
  version: 2;
  tache: SpeakingTache;
  met: PracticeGoalCode[];
  nextFocus: string;
  /** Null when too little was said. The level follows from the mark. */
  rating: { mark: number; reason: string } | null;
  /** Null for a Tâche of a mock exam, where `tcf_speaking_exams.review` holds it. */
  review: PracticeReview | null;
};

/** What `record_speaking_practice` receives. */
export type PracticeInput = {
  practiceId: string;
  kind: "practice" | "exam";
  taches: {
    tache: SpeakingTache;
    taskId?: string;
    met?: PracticeGoalCode[];
    nextFocus: string;
    rating?: { level: SpeakingLevel; mark: number; reason: string };
  }[];
  criteria?: CriteriaReview;
  corrections: PracticeCorrection[];
  summary: string;
};

export const MAX_CORRECTIONS: Record<PracticeInput["kind"], number> = { practice: 3, exam: 5 };

/** Why Claude cannot save this, in words it can act on; null when nothing is wrong. */
export function practiceProblem({ kind, taches, criteria, corrections }: PracticeInput): string | null {
  if (kind === "practice" && taches.length !== 1) {
    return "Save each practice on its own, one Tâche with its own practiceId. Kind exam is only for get_speaking_exam.";
  }
  for (const [index, { tache, taskId, met, rating }] of taches.entries()) {
    if (taches.findIndex((other) => other.tache === tache) !== index) return `Tâche ${tache} is there twice. Send each Tâche once.`;
    if (tache !== 1 && !taskId) return `Tâche ${tache} needs its taskId from get_speaking_task or get_speaking_exam.`;
    if (tache !== 1 && !met) return `Tâche ${tache} needs met: the goals the user met, or an empty list.`;
    const goals = checkGoals(tache, met ?? []);
    if (!goals.ok) return `These goals do not belong to Tâche ${tache}: ${goals.wrong.join(", ")}.`;
    if (!rating) continue;
    const [lowest, highest] = LEVEL_BANDS[rating.level];
    if (rating.mark < lowest || rating.mark > highest) {
      return `Tâche ${tache}: ${levelLabel(rating.level)} goes from ${lowest} to ${highest}, not ${rating.mark}. Change the level or the mark.`;
    }
  }
  if (!criteria && taches.some(({ rating }) => rating)) return "Send the five criteria with a rating.";
  if (corrections.length > MAX_CORRECTIONS[kind]) return `Send at most ${MAX_CORRECTIONS[kind]} corrections, the most important ones.`;
  return null;
}

const INTERVIEW_THEMES = [
  "family and friends",
  "work or studies",
  "daily routine",
  "tastes and free time",
  "a past event",
  "home and neighbourhood",
  "plans",
  "travel",
] as const;

/** Three different themes for Tâche 1. */
export function drawThemes(random: () => number = Math.random): string[] {
  const left: string[] = [...INTERVIEW_THEMES];
  return Array.from({ length: 3 }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
}

/** Sorts the goals into met and missing, or names the ones that belong to another Tâche. */
export function checkGoals(
  tache: SpeakingTache,
  met: readonly PracticeGoalCode[],
): { ok: true; met: PracticeGoalCode[]; missing: PracticeGoalCode[] } | { ok: false; wrong: PracticeGoalCode[] } {
  const codes = PRACTICE_GOALS[tache].map((goal) => goal.code);
  const wrong = [...new Set(met)].filter((code) => !codes.includes(code));
  if (wrong.length > 0) return { ok: false, wrong };
  return { ok: true, met: codes.filter((code) => met.includes(code)), missing: codes.filter((code) => !met.includes(code)) };
}

/** Plain words without accents, plural endings, or "j'ai", which would answer to the topic "AI". */
function words(text: string): string[] {
  const plain = text
    .toLowerCase()
    .replace(/\bj['’]ai\b/g, " ")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return plain.split(/[^a-z0-9]+/).filter(Boolean).map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word));
}

/**
 * Every word of the topic is in the fields, whole or, from four letters, as the start of one
 * ("sport" in "sportif", not in "transport"). Words of one or two letters count only when the
 * topic has nothing longer ("TV").
 */
export function matchesTopic(topic: string, fields: readonly (string | null | undefined)[]): boolean {
  if (!topic.trim()) return true;
  const all = words(topic);
  const long = all.filter((word) => word.length > 2);
  const wanted = long.length > 0 ? long : all;
  const text = words(fields.filter(Boolean).join(" "));
  return wanted.length > 0 && wanted.every((word) => text.some((other) => (word.length > 3 ? other.startsWith(word) : other === word)));
}

/** The prompts without the one just turned down, unless nothing else is left. */
export function skipTask<T extends { task: { id: string } }>(prompts: readonly T[], id: string | undefined): readonly T[] {
  const others = prompts.filter((prompt) => prompt.task.id !== id);
  return others.length > 0 ? others : prompts;
}

/** One of the least practised prompts, at random; null only when there are none. */
export function choosePrompt<T extends { practised: number }>(prompts: readonly T[], random: () => number = Math.random): T | null {
  const fewest = Math.min(...prompts.map((prompt) => prompt.practised));
  const pool = prompts.filter((prompt) => prompt.practised === fewest);
  return pool[Math.floor(random() * pool.length)] ?? null;
}
