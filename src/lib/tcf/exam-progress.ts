/** Mock-exam answers by question position, as ExamRunner keeps them. */
export type ExamAnswers = Record<number, number>;

/** The real TCF section lengths; the exam timer counts down from these. */
export const EXAM_DURATION_SECONDS: Record<"listening" | "reading", number> = {
  listening: 35 * 60,
  reading: 60 * 60,
};

/** Per account, skill and test, in this browser's local storage. */
export function examProgressKey(owner: string, skill: "listening" | "reading", testLabel: string): string {
  return `${owner}:tcf-exam:${skill}:${testLabel}`;
}

/** Stored with the question ids so answers never land on a re-imported or different test. */
export function encodeExamProgress(questionIds: string[], answers: ExamAnswers, remainingSeconds?: number): string {
  return JSON.stringify({ ids: questionIds, answers, remainingSeconds, savedAt: Date.now() });
}

function parseObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Seconds left on the timer saved for exactly these questions; null for another test or an old save. */
export function decodeExamRemaining(raw: string | null, questionIds: string[]): number | null {
  const parsed = parseObject(raw);
  if (!parsed || !Array.isArray(parsed.ids) || parsed.ids.join("\n") !== questionIds.join("\n")) return null;
  const { remainingSeconds } = parsed;
  return typeof remainingSeconds === "number" && Number.isFinite(remainingSeconds)
    ? Math.max(0, Math.floor(remainingSeconds))
    : null;
}

/** How far a saved exam got, for the test list (which has no question ids to check). */
export function peekExamProgress(raw: string | null): { answered: number; savedAt: number | null } | null {
  const parsed = parseObject(raw);
  if (!parsed || typeof parsed.answers !== "object" || parsed.answers === null) return null;
  const answered = Object.keys(parsed.answers).length;
  if (answered === 0) return null;
  return { answered, savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : null };
}

/** Answers saved for exactly these questions, keeping only in-range choices; otherwise null. */
export function decodeExamProgress(raw: string | null, questionIds: string[]): ExamAnswers | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { ids, answers } = parsed as { ids?: unknown; answers?: unknown };
    if (!Array.isArray(ids) || ids.join("\n") !== questionIds.join("\n")) return null;
    if (typeof answers !== "object" || answers === null) return null;
    const restored: ExamAnswers = {};
    for (const [key, value] of Object.entries(answers)) {
      const index = Number(key);
      if (Number.isInteger(index) && index >= 0 && index < questionIds.length && Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 3) {
        restored[index] = value as number;
      }
    }
    return restored;
  } catch {
    return null;
  }
}
