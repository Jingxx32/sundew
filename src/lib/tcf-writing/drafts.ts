import { WRITING_EXAM_SECONDS } from "./constants";

/** A mock exam's three answers and seconds left, kept in this browser until hand-in. */
export type ExamDrafts = { texts: [string, string, string]; remaining: number };

/** Per account and attempt, in this browser's local storage. */
export function draftKey(owner: string, attemptId: string): string {
  return `${owner}:tcf-writing-exam:${attemptId}`;
}

export function encodeDrafts(d: ExamDrafts): string {
  return JSON.stringify({ texts: d.texts, remaining: d.remaining });
}

/** The saved drafts, or null for anything that is not three texts and a number. */
export function decodeDrafts(raw: string | null): ExamDrafts | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { texts, remaining } = parsed as { texts?: unknown; remaining?: unknown };
    if (!Array.isArray(texts) || texts.length !== 3 || texts.some((t) => typeof t !== "string")) return null;
    if (typeof remaining !== "number" || !Number.isFinite(remaining)) return null;
    return {
      texts: texts as [string, string, string],
      remaining: Math.min(WRITING_EXAM_SECONDS, Math.max(0, Math.floor(remaining))),
    };
  } catch {
    return null;
  }
}

/** How many tasks have text, for the exam list; null when nothing is saved. */
export function peekDrafts(raw: string | null): { written: number } | null {
  const drafts = decodeDrafts(raw);
  return drafts ? { written: drafts.texts.filter((t) => t.trim()).length } : null;
}
