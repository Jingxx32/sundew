"use server";

import { and, eq, inArray, like } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getChatAI, MODELS } from "@/lib/ai/client";
import { db } from "@/lib/db";
import { userSettings } from "@/lib/db/schema";
import type { CefrLevel } from "@/lib/cefr";
import { CEFR_LEVELS } from "@/lib/cefr";
import { requireAdmin, requireUser } from "@/lib/auth/session";
import { isValidDailyWords, type DailyWordLimits } from "@/lib/vocabulary/daily-plan";
import { DAILY_WORDS_KEYS, loadDeckSettings, type DeckSettings } from "@/lib/vocabulary/deck-service";

export type ApiKeyStatus =
  | { ok: true; maskedKey: string; models: typeof MODELS }
  | { ok: false; error: string };

export async function testApiKey(): Promise<ApiKeyStatus> {
  await requireAdmin();
  const key = process.env.NEBIUS_API_KEY;
  if (!key) {
    return { ok: false, error: "NEBIUS_API_KEY is not set in your .env file." };
  }

  try {
    await (await getChatAI(null)).models.list();
    const maskedKey = key.slice(0, 7) + "·".repeat(16) + key.slice(-4);
    return { ok: true, maskedKey, models: MODELS };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return { ok: false, error: message };
  }
}

/* ------------------------------------------------------------------ */
/*  getCefrLevel / setCefrLevel                                        */
/* ------------------------------------------------------------------ */

export async function getCefrLevel(): Promise<CefrLevel | null> {
  const user = await requireUser();
  const row = await db
    .select()
    .from(userSettings)
    .where(and(eq(userSettings.userId, user.id), eq(userSettings.key, "cefr_level")))
    .limit(1)
    .then((r) => r[0] ?? null);
  const val = row?.value;
  return CEFR_LEVELS.includes(val as CefrLevel) ? (val as CefrLevel) : null;
}

export async function setCefrLevel(level: CefrLevel): Promise<void> {
  const user = await requireUser();
  await db
    .insert(userSettings)
    .values({ userId: user.id, key: "cefr_level", value: level })
    .onConflictDoUpdate({
      target: [userSettings.userId, userSettings.key],
      set: { value: level, updatedAt: new Date() },
    });
  revalidatePath("/settings");
}

/* ------------------------------------------------------------------ */
/*  getTranscriptAlwaysShow / setTranscriptAlwaysShow                  */
/* ------------------------------------------------------------------ */

export async function getTranscriptAlwaysShow(): Promise<boolean> {
  const user = await requireUser();
  const row = await db
    .select()
    .from(userSettings)
    .where(and(eq(userSettings.userId, user.id), eq(userSettings.key, "tcf_transcript_always_show")))
    .limit(1)
    .then((r) => r[0] ?? null);
  return row?.value === "true";
}

export async function setTranscriptAlwaysShow(on: boolean): Promise<void> {
  const user = await requireUser();
  const value = on ? "true" : "false";
  await db
    .insert(userSettings)
    .values({ userId: user.id, key: "tcf_transcript_always_show", value })
    .onConflictDoUpdate({
      target: [userSettings.userId, userSettings.key],
      set: { value, updatedAt: new Date() },
    });
}

/* ------------------------------------------------------------------ */
/*  getTcfQuestionNotes                                                */
/* ------------------------------------------------------------------ */

/** A problem with a TCF question, waiting for the user to decide. */
export interface TcfQuestionNote {
  /** A doubtful answer key, wrong content, a small text error, or the same question in another level. */
  kind: "answer" | "content" | "text" | "repeat";
  /** Index of the option that is probably right, when the stored answer is in doubt. */
  suggested?: number;
  text: string;
}

const TCF_QUESTION_NOTE_PREFIX = "tcf_question_note:";

/** The user's own notes, by question id. One setting per question: deleting it removes the note. */
export async function getTcfQuestionNotes(): Promise<Record<string, TcfQuestionNote>> {
  const user = await requireUser();
  const rows = await db
    .select({ key: userSettings.key, value: userSettings.value })
    .from(userSettings)
    .where(and(eq(userSettings.userId, user.id), like(userSettings.key, `${TCF_QUESTION_NOTE_PREFIX}%`)));
  return Object.fromEntries(
    rows.map((row) => [row.key.slice(TCF_QUESTION_NOTE_PREFIX.length), JSON.parse(row.value) as TcfQuestionNote]),
  );
}

/* ------------------------------------------------------------------ */
/*  getSpeakingProfile / setSpeakingProfile                            */
/* ------------------------------------------------------------------ */

export async function getSpeakingProfile(): Promise<string> {
  const user = await requireUser();
  const row = await db
    .select()
    .from(userSettings)
    .where(and(eq(userSettings.userId, user.id), eq(userSettings.key, "speaking_profile")))
    .limit(1)
    .then((r) => r[0] ?? null);
  return row?.value ?? "";
}

export async function setSpeakingProfile(text: string): Promise<void> {
  const user = await requireUser();
  await db
    .insert(userSettings)
    .values({ userId: user.id, key: "speaking_profile", value: text })
    .onConflictDoUpdate({
      target: [userSettings.userId, userSettings.key],
      set: { value: text, updatedAt: new Date() },
    });
  revalidatePath("/settings");
}

/* ------------------------------------------------------------------ */
/*  getStudyGoal / setStudyGoal — the anchor for Readiness & /today    */
/* ------------------------------------------------------------------ */

export type StudyGoal = {
  learningMode: "general" | "tcf";
  /** Target CLB/NCLC level, 4–10. null = not set. */
  targetClb: number | null;
  /** Exam date as YYYY-MM-DD. null = long-term prep, no date yet. */
  examDate: string | null;
  /** IANA time zone used for Today and weekly boundaries. */
  timeZone: string;
};

const EXAM_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!EXAM_DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export async function getStudyGoal(): Promise<StudyGoal> {
  const user = await requireUser();
  const rows = await db
    .select()
    .from(userSettings)
    .where(and(eq(userSettings.userId, user.id), inArray(userSettings.key, ["learning_mode", "target_clb", "exam_date", "time_zone"])));
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const clb = Number(map.get("target_clb"));
  const date = map.get("exam_date") ?? "";
  const explicitMode = map.get("learning_mode");
  const targetClb = Number.isInteger(clb) && clb >= 4 && clb <= 10 ? clb : null;
  const examDate = isValidCalendarDate(date) ? date : null;
  const timeZoneRaw = map.get("time_zone") ?? "UTC";
  return {
    learningMode: explicitMode === "general" || explicitMode === "tcf"
      ? explicitMode
      : targetClb !== null || examDate !== null ? "tcf" : "general",
    targetClb,
    examDate,
    timeZone: isValidTimeZone(timeZoneRaw) ? timeZoneRaw : "UTC",
  };
}

export async function setStudyGoal(goal: StudyGoal): Promise<void> {
  const user = await requireUser();
  const clb =
    goal.targetClb !== null && Number.isInteger(goal.targetClb) && goal.targetClb >= 4 && goal.targetClb <= 10
      ? String(goal.targetClb)
      : "";
  const date = goal.examDate && EXAM_DATE_RE.test(goal.examDate) ? goal.examDate : "";
  if (goal.examDate && !isValidCalendarDate(goal.examDate)) throw new Error("Invalid exam date");
  if (!isValidTimeZone(goal.timeZone)) throw new Error("Invalid time zone");
  const learningMode = goal.learningMode === "tcf" ? "tcf" : "general";
  const entries = [
    ["learning_mode", learningMode],
    ["target_clb", clb],
    ["exam_date", date],
    ["time_zone", goal.timeZone],
  ] as const;
  await db.transaction(async (tx) => {
    for (const [key, value] of entries) {
      await tx
        .insert(userSettings)
        .values({ userId: user.id, key, value })
        .onConflictDoUpdate({
          target: [userSettings.userId, userSettings.key],
          set: { value, updatedAt: new Date() },
        });
    }
  });
  revalidatePath("/settings");
  revalidatePath("/progress");
  revalidatePath("/today");
}

/* ------------------------------------------------------------------ */
/*  getDailyWords / setDailyWords — deck words per day                 */
/* ------------------------------------------------------------------ */

export async function getDailyWords(): Promise<DeckSettings> {
  const user = await requireUser();
  return loadDeckSettings(user.id);
}

export async function setDailyWords(limits: DailyWordLimits): Promise<void> {
  const user = await requireUser();
  if (!isValidDailyWords(limits)) throw new Error("Invalid daily words");
  const entries = [
    [DAILY_WORDS_KEYS.newPerDay, String(limits.newPerDay)],
    [DAILY_WORDS_KEYS.totalPerDay, String(limits.totalPerDay)],
  ] as const;
  await db.transaction(async (tx) => {
    for (const [key, value] of entries) {
      await tx
        .insert(userSettings)
        .values({ userId: user.id, key, value })
        .onConflictDoUpdate({
          target: [userSettings.userId, userSettings.key],
          set: { value, updatedAt: new Date() },
        });
    }
  });
  revalidatePath("/settings");
}
