import type { SpeakingBankTache } from "./constants";

/**
 * Untimed speaking practice with Claude (the connector at `/api/mcp`): the goals that end a
 * practice, what is saved of it, and which prompt comes next. Pure: no database access.
 */

export type PracticeGoalCode =
  | "five_questions"
  | "follow_ups"
  | "open_close"
  | "position"
  | "two_arguments"
  | "objection"
  | "closing";

/** In display order. What each goal takes is in the description of `get_speaking_task`. */
export const PRACTICE_GOALS: Record<SpeakingBankTache, readonly { code: PracticeGoalCode; label: string }[]> = {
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

/** `speaking_sessions.report` of a `chat_practice` session. */
export type ChatPracticeReport = {
  version: 1;
  tache: SpeakingBankTache;
  met: PracticeGoalCode[];
  corrections: PracticeCorrection[];
  nextFocus: string;
};

/** Sorts the goals into met and missing, or names the ones that belong to the other Tâche. */
export function checkGoals(
  tache: SpeakingBankTache,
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
