"use server";

import { and, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  speakingPrompts,
  speakingSessions,
  speakingSimulations,
  speakingTurns,
  tcfSpeakingExams,
  tcfSpeakingScenarios,
  tcfSpeakingSets,
  tcfSpeakingTasks,
} from "@/lib/db/schema";
import { requireFeature } from "@/lib/access/guard";
import { guestTcfSampleEnabled, tcfAccessFor, type TcfAccess } from "@/lib/access/tcf-scope";
import { UserFacingError } from "@/lib/user-error";
import { upsertBankPrompt } from "@/lib/tcf-speaking/bank-prompt";
import type { SpeakingBankTache } from "@/lib/tcf-speaking/constants";
import type { SegmentAssessment } from "@/lib/speech/merge-segments";
import { PRACTICE_GOALS, type ChatPracticeReport, type PracticeReview } from "@/lib/tcf-speaking/practice";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SpeakingBankItem = {
  id: string;
  tache: SpeakingBankTache;
  promptFr: string;
  translationEn: string | null;
  lastSeen: string;
  timesSeen: number;
  monthsSeen: string[];
  scenario: {
    id: string;
    key: string;
    category: string;
    tag: string;
    title: string;
  } | null;
  practicedCount: number;
};

export type SpeakingBankSetItem = {
  id: string;
  month: string;
  monthsSeen: string[];
  number: number;
  free: boolean;
  tache2: SpeakingBankItem[];
  tache3: SpeakingBankItem[];
};

/** Bank prompts a scope may open (null = all). Sets can point at reworded copies, so each copy's primary counts too. */
async function allowedTaskIdsForScope(scope: TcfAccess): Promise<Set<string> | null> {
  if (scope === "full") return null;
  if (scope === "none") return new Set();
  const freeSets = await db
    .select({ task2Ids: tcfSpeakingSets.task2Ids, task3Ids: tcfSpeakingSets.task3Ids })
    .from(tcfSpeakingSets)
    .where(eq(tcfSpeakingSets.free, true));
  const ids = new Set<string>();
  for (const s of freeSets) {
    for (const id of s.task2Ids) ids.add(id);
    for (const id of s.task3Ids) ids.add(id);
  }
  if (ids.size === 0) return ids;
  const copies = await db
    .select({ primaryId: tcfSpeakingTasks.duplicateOfId })
    .from(tcfSpeakingTasks)
    .where(and(inArray(tcfSpeakingTasks.id, [...ids]), isNotNull(tcfSpeakingTasks.duplicateOfId)));
  for (const c of copies) if (c.primaryId) ids.add(c.primaryId);
  return ids;
}

export async function listSpeakingBankData(): Promise<{
  scope: TcfAccess;
  tache2: SpeakingBankItem[];
  tache3: SpeakingBankItem[];
  sets: SpeakingBankSetItem[];
}> {
  const user = await requireFeature("speaking");
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  if (scope === "none") return { scope, tache2: [], tache3: [], sets: [] };

  const allowedIds = await allowedTaskIdsForScope(scope);
  if (allowedIds && allowedIds.size === 0) return { scope, tache2: [], tache3: [], sets: [] };

  const [taskRows, setRows, practicedRows] = await Promise.all([
    db
      .select({
        id: tcfSpeakingTasks.id,
        tache: tcfSpeakingTasks.tache,
        promptFr: tcfSpeakingTasks.promptFr,
        translationEn: tcfSpeakingTasks.translationEn,
        lastSeen: tcfSpeakingTasks.lastSeen,
        timesSeen: tcfSpeakingTasks.timesSeen,
        monthsSeen: tcfSpeakingTasks.monthsSeen,
        duplicateOfId: tcfSpeakingTasks.duplicateOfId,
        scenarioId: tcfSpeakingScenarios.id,
        scenarioKey: tcfSpeakingScenarios.key,
        scenarioCategory: tcfSpeakingScenarios.category,
        scenarioTag: tcfSpeakingScenarios.tag,
        scenarioTitle: tcfSpeakingScenarios.title,
      })
      .from(tcfSpeakingTasks)
      .leftJoin(tcfSpeakingScenarios, eq(tcfSpeakingTasks.scenarioId, tcfSpeakingScenarios.id))
      .where(allowedIds ? inArray(tcfSpeakingTasks.id, [...allowedIds]) : undefined)
      .orderBy(desc(tcfSpeakingTasks.lastSeen), desc(tcfSpeakingTasks.timesSeen), tcfSpeakingTasks.id),
    db
      .select()
      .from(tcfSpeakingSets)
      .where(scope === "sample" ? eq(tcfSpeakingSets.free, true) : undefined)
      .orderBy(desc(tcfSpeakingSets.month), tcfSpeakingSets.number),
    db
      .select({
        tcfSpeakingTaskId: speakingPrompts.tcfSpeakingTaskId,
        n: sql<number>`count(${speakingSessions.id})::int`,
      })
      .from(speakingPrompts)
      .innerJoin(
        speakingSessions,
        and(
          eq(speakingSessions.promptId, speakingPrompts.id),
          eq(speakingSessions.userId, user.id),
          eq(speakingSessions.status, "completed"),
        ),
      )
      .where(sql`${speakingPrompts.tcfSpeakingTaskId} is not null`)
      .groupBy(speakingPrompts.tcfSpeakingTaskId),
  ]);

  const practicedMap = new Map<string, number>();
  for (const r of practicedRows) {
    if (r.tcfSpeakingTaskId) practicedMap.set(r.tcfSpeakingTaskId, r.n);
  }

  const byId = new Map<string, SpeakingBankItem>();
  const tache2: SpeakingBankItem[] = [];
  const tache3: SpeakingBankItem[] = [];

  for (const r of taskRows) {
    if (r.tache !== 2 && r.tache !== 3) continue;
    const item: SpeakingBankItem = {
      id: r.id,
      tache: r.tache,
      promptFr: r.promptFr,
      translationEn: r.translationEn,
      lastSeen: r.lastSeen,
      timesSeen: r.timesSeen,
      monthsSeen: r.monthsSeen,
      scenario:
        r.scenarioId && r.scenarioKey && r.scenarioCategory && r.scenarioTag && r.scenarioTitle
          ? {
              id: r.scenarioId,
              key: r.scenarioKey,
              category: r.scenarioCategory,
              tag: r.scenarioTag,
              title: r.scenarioTitle,
            }
          : null,
      practicedCount: practicedMap.get(r.duplicateOfId ?? r.id) ?? 0,
    };
    byId.set(item.id, item);
    // Copies keep their own wording inside sets; the prompt lists show primaries only.
    if (r.duplicateOfId) continue;
    if (item.tache === 2) tache2.push(item);
    else tache3.push(item);
  }

  const sets: SpeakingBankSetItem[] = setRows.map((s) => ({
    id: s.id,
    month: s.month,
    monthsSeen: s.monthsSeen,
    number: s.number,
    free: s.free,
    tache2: s.task2Ids.map((id) => byId.get(id)).filter((x): x is SpeakingBankItem => !!x),
    tache3: s.task3Ids.map((id) => byId.get(id)).filter((x): x is SpeakingBankItem => !!x),
  }));

  return { scope, tache2, tache3, sets };
}

/** Makes a bank prompt available to the Pronunciation Lab. */
export async function openSpeakingBankPrompt(taskId: string): Promise<{ promptId: string }> {
  const user = await requireFeature("speaking");
  if (!UUID.test(taskId)) throw new Error("Speaking prompt not found");
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const allowedIds = await allowedTaskIdsForScope(scope);
  if (allowedIds && !allowedIds.has(taskId)) throw new UserFacingError("FORBIDDEN");

  const [row] = await db
    .select({
      id: tcfSpeakingTasks.id,
      tache: tcfSpeakingTasks.tache,
      promptFr: tcfSpeakingTasks.promptFr,
      duplicateOfId: tcfSpeakingTasks.duplicateOfId,
      scenarioTitle: tcfSpeakingScenarios.title,
    })
    .from(tcfSpeakingTasks)
    .leftJoin(tcfSpeakingScenarios, eq(tcfSpeakingTasks.scenarioId, tcfSpeakingScenarios.id))
    .where(eq(tcfSpeakingTasks.id, taskId))
    .limit(1);

  if (!row) throw new Error("Speaking prompt not found");
  return { promptId: await upsertBankPrompt(db, row) };
}

/** Load a single Tâche 2 bank task for the Task 2 simulation setup page. */
export async function getBankTask2ForSimulation(taskId: string): Promise<{
  id: string;
  title: string;
  promptFr: string;
  translationEn: string | null;
  lastSeen: string;
} | null> {
  const user = await requireFeature("speaking");
  if (!UUID.test(taskId)) return null;
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const allowedIds = await allowedTaskIdsForScope(scope);
  if (allowedIds && !allowedIds.has(taskId)) return null;

  const [row] = await db
    .select({
      id: tcfSpeakingTasks.id,
      tache: tcfSpeakingTasks.tache,
      promptFr: tcfSpeakingTasks.promptFr,
      translationEn: tcfSpeakingTasks.translationEn,
      lastSeen: tcfSpeakingTasks.lastSeen,
      scenarioTitle: tcfSpeakingScenarios.title,
    })
    .from(tcfSpeakingTasks)
    .leftJoin(tcfSpeakingScenarios, eq(tcfSpeakingTasks.scenarioId, tcfSpeakingScenarios.id))
    .where(and(eq(tcfSpeakingTasks.id, taskId), eq(tcfSpeakingTasks.tache, 2)))
    .limit(1);

  if (!row) return null;
  return {
    id: row.id,
    title: row.scenarioTitle ?? "Tâche 2 prompt",
    promptFr: row.promptFr,
    translationEn: row.translationEn,
    lastSeen: row.lastSeen,
  };
}

/** Pick a random in-scope Tâche 2 bank task id for Task 2 simulation. */
export async function pickRandomBankTask2Id(excludeId?: string): Promise<string | null> {
  const user = await requireFeature("speaking");
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const allowedIds = await allowedTaskIdsForScope(scope);
  if (allowedIds && allowedIds.size === 0) return null;

  const where = allowedIds
    ? and(eq(tcfSpeakingTasks.tache, 2), isNull(tcfSpeakingTasks.duplicateOfId), inArray(tcfSpeakingTasks.id, [...allowedIds]))
    : and(eq(tcfSpeakingTasks.tache, 2), isNull(tcfSpeakingTasks.duplicateOfId));

  const rows = await db.select({ id: tcfSpeakingTasks.id }).from(tcfSpeakingTasks).where(where);
  const pool = excludeId && rows.length > 1 ? rows.filter((r) => r.id !== excludeId) : rows;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

export type SpeakingRecentItem = {
  /** The session, or the exam for `mock_exam`. */
  id: string;
  mode: "simulation" | "script_practice" | "chat_practice" | "mock_exam";
  status: "active" | "completed" | "abandoned";
  title: string;
  promptId: string | null;
  startedAt: Date;
  overall: number | null;
  /** With Claude only, out of 20; null when not rated. */
  mark: number | null;
  /** Practice with Claude on Tâche 2 or 3 only. */
  goals: { met: number; total: number } | null;
};

export type SpeakingHome = {
  scope: TcfAccess;
  taches: Array<{ tache: SpeakingBankTache; total: number; practiced: number }>;
  tache1PromptId: string | null;
  setsTotal: number;
  newestMonth: { month: string; sets: number } | null;
  quickStartTaskId: string | null;
  recent: SpeakingRecentItem[];
};

const RECENT_ITEMS = 4;

/** Everything the Speaking home shows: per-Tâche progress, Quick start, sets, recent sessions. */
export async function getSpeakingHome(): Promise<SpeakingHome> {
  const user = await requireFeature("speaking");
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const allowedIds = await allowedTaskIdsForScope(scope);
  const bankOpen = !allowedIds || allowedIds.size > 0;

  const [taskRows, practicedRows, setRows, [tache1], recentRows, examRows] = await Promise.all([
    bankOpen
      ? db
          .select({ id: tcfSpeakingTasks.id, tache: tcfSpeakingTasks.tache })
          .from(tcfSpeakingTasks)
          .where(
            allowedIds
              ? and(isNull(tcfSpeakingTasks.duplicateOfId), inArray(tcfSpeakingTasks.id, [...allowedIds]))
              : isNull(tcfSpeakingTasks.duplicateOfId),
          )
      : Promise.resolve([]),
    db
      .selectDistinct({ taskId: speakingPrompts.tcfSpeakingTaskId })
      .from(speakingPrompts)
      .innerJoin(
        speakingSessions,
        and(
          eq(speakingSessions.promptId, speakingPrompts.id),
          eq(speakingSessions.userId, user.id),
          eq(speakingSessions.status, "completed"),
        ),
      )
      .where(sql`${speakingPrompts.tcfSpeakingTaskId} is not null`),
    scope === "none"
      ? Promise.resolve([])
      : db
          .select({ month: tcfSpeakingSets.month })
          .from(tcfSpeakingSets)
          .where(scope === "sample" ? eq(tcfSpeakingSets.free, true) : undefined),
    db
      .select({ id: speakingPrompts.id })
      .from(speakingPrompts)
      .where(eq(speakingPrompts.task, 1))
      .orderBy(speakingPrompts.createdAt)
      .limit(1),
    db
      .select({
        sessionId: speakingSessions.id,
        mode: speakingSessions.mode,
        status: speakingSessions.status,
        promptId: speakingSessions.promptId,
        startedAt: speakingSessions.startedAt,
        report: speakingSessions.report,
        overall: sql<number | null>`round((${speakingSessions.scores}->>'overall')::numeric)::int`,
        promptText: speakingPrompts.prompt,
        promptContext: speakingPrompts.context,
        snapshot: speakingSimulations.scenarioSnapshot,
      })
      .from(speakingSessions)
      .leftJoin(speakingPrompts, eq(speakingPrompts.id, speakingSessions.promptId))
      .leftJoin(speakingSimulations, eq(speakingSimulations.sessionId, speakingSessions.id))
      // Simulations resume from their own page; an unfinished lab run lives only in the browser, so skip it.
      .where(
        and(
          eq(speakingSessions.userId, user.id),
          // A mock exam is one line, not one per Tâche.
          isNull(speakingSessions.examId),
          or(eq(speakingSessions.mode, "simulation"), eq(speakingSessions.status, "completed")),
        ),
      )
      .orderBy(desc(speakingSessions.startedAt))
      .limit(RECENT_ITEMS),
    db
      .select({ id: tcfSpeakingExams.id, mark: tcfSpeakingExams.mark, startedAt: tcfSpeakingExams.createdAt })
      .from(tcfSpeakingExams)
      .where(eq(tcfSpeakingExams.userId, user.id))
      .orderBy(desc(tcfSpeakingExams.createdAt))
      .limit(RECENT_ITEMS),
  ]);

  const practiced = new Set(practicedRows.map((r) => r.taskId));
  const taches = ([2, 3] as const).map((tache) => {
    const ids = taskRows.filter((t) => t.tache === tache).map((t) => t.id);
    return { tache, total: ids.length, practiced: ids.filter((id) => practiced.has(id)).length };
  });

  const t2 = taskRows.filter((t) => t.tache === 2).map((t) => t.id);
  const fresh = t2.filter((id) => !practiced.has(id));
  const pool = fresh.length > 0 ? fresh : t2;
  const quickStartTaskId = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : null;

  const sessions = recentRows.map((r): SpeakingRecentItem => {
    const goals = r.report ? PRACTICE_GOALS[r.report.tache].length : 0;
    return {
      id: r.sessionId,
      mode: r.mode,
      status: r.status,
      title:
        r.snapshot?.title ??
        r.promptContext ??
        r.promptText ??
        (r.report?.tache === 1 ? "Interview about yourself" : "Speaking practice"),
      promptId: r.promptId,
      startedAt: r.startedAt,
      overall: r.mode === "script_practice" ? r.overall : null,
      mark: r.report?.rating?.mark ?? null,
      goals: r.report && goals > 0 ? { met: r.report.met.length, total: goals } : null,
    };
  });
  const exams = examRows.map(
    (exam): SpeakingRecentItem => ({
      ...exam,
      mode: "mock_exam",
      status: "completed",
      title: "Mock exam",
      promptId: null,
      overall: null,
      goals: null,
    }),
  );
  const recent = [...sessions, ...exams].toSorted((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, RECENT_ITEMS);

  const newest = setRows.reduce<string | null>((max, s) => (!max || s.month > max ? s.month : max), null);

  return {
    scope,
    taches,
    tache1PromptId: tache1?.id ?? null,
    setsTotal: setRows.length,
    newestMonth: newest ? { month: newest, sets: setRows.filter((s) => s.month === newest).length } : null,
    quickStartTaskId,
    recent,
  };
}

/** One Tâche done with Claude. `promptFr` is null for Tâche 1. */
export type TacheResult = { report: ChatPracticeReport; promptFr: string | null; translationEn: string | null };

/** The newest one-minute recording scored for a practice with Claude. */
async function latestPronunciation(userId: string, sessionId: string): Promise<SegmentAssessment | null> {
  const [turn] = await db
    .select({ transcript: speakingTurns.text, assessment: speakingTurns.assessment })
    .from(speakingTurns)
    .where(and(eq(speakingTurns.sessionId, sessionId), eq(speakingTurns.userId, userId)))
    .orderBy(desc(speakingTurns.createdAt))
    .limit(1);
  return turn?.assessment ? { transcript: turn.transcript, ...turn.assessment } : null;
}

/** The user's sessions with Claude that match, each with its prompt. */
function chatSessions(userId: string, where: SQL) {
  return db
    .select({
      id: speakingSessions.id,
      examId: speakingSessions.examId,
      startedAt: speakingSessions.startedAt,
      promptFr: speakingPrompts.prompt,
      translationEn: tcfSpeakingTasks.translationEn,
      report: speakingSessions.report,
    })
    .from(speakingSessions)
    .leftJoin(speakingPrompts, eq(speakingPrompts.id, speakingSessions.promptId))
    .leftJoin(tcfSpeakingTasks, eq(tcfSpeakingTasks.id, speakingPrompts.tcfSpeakingTaskId))
    .where(and(eq(speakingSessions.userId, userId), eq(speakingSessions.mode, "chat_practice"), where));
}

/** One saved practice with Claude, or null when the user has none with this id. */
export async function getChatPractice(
  sessionId: string,
): Promise<(TacheResult & { examId: string | null; practisedAt: Date; pronunciation: SegmentAssessment | null }) | null> {
  const user = await requireFeature("speaking");
  if (!UUID.test(sessionId)) return null;

  const [[row], pronunciation] = await Promise.all([
    chatSessions(user.id, eq(speakingSessions.id, sessionId)),
    latestPronunciation(user.id, sessionId),
  ]);
  if (!row?.report) return null;
  const { examId, startedAt, promptFr, translationEn, report } = row;
  return { examId, practisedAt: startedAt, promptFr, translationEn, report, pronunciation };
}

/** One saved mock exam with Claude, or null when the user has none with this id. */
export async function getSpeakingExam(examId: string): Promise<{
  takenAt: Date;
  mark: number | null;
  review: PracticeReview;
  /** In order; a Tâche the user did not reach is missing. */
  taches: TacheResult[];
  /** The last Tâche's session, which holds the recording. */
  recordingSessionId: string;
  pronunciation: SegmentAssessment | null;
} | null> {
  const user = await requireFeature("speaking");
  if (!UUID.test(examId)) return null;

  const [[exam], rows] = await Promise.all([
    db
      .select({ takenAt: tcfSpeakingExams.createdAt, mark: tcfSpeakingExams.mark, review: tcfSpeakingExams.review })
      .from(tcfSpeakingExams)
      .where(and(eq(tcfSpeakingExams.id, examId), eq(tcfSpeakingExams.userId, user.id))),
    chatSessions(user.id, eq(speakingSessions.examId, examId)),
  ]);
  const sessions = rows
    .flatMap(({ id, promptFr, translationEn, report }) => (report ? [{ id, promptFr, translationEn, report }] : []))
    .toSorted((a, b) => a.report.tache - b.report.tache);
  const last = sessions.at(-1);
  if (!exam || !last) return null;
  return {
    ...exam,
    taches: sessions.map(({ promptFr, translationEn, report }) => ({ promptFr, translationEn, report })),
    recordingSessionId: last.id,
    pronunciation: await latestPronunciation(user.id, last.id),
  };
}
