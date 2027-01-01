import { and, desc, eq, or, sql } from "drizzle-orm";
import { requireFeature } from "@/lib/access/guard";
import { db } from "@/lib/db";
import { speakingSessions, speakingTurns } from "@/lib/db/schema";
import { knownErrorResponse, routeErrorResponse } from "@/lib/route-error";
import { MAX_TURN_BYTES, PRONUNCIATION_SECONDS, wavDurationSeconds } from "@/lib/speaking/audio";
import { assessPronunciation } from "@/lib/speech/azure";

export const runtime = "nodejs";
/** Azure takes about half as long as the recording. */
export const maxDuration = 90;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Scores one recording for a practice or mock exam with Claude; an exam keeps it with its last Tâche.
 * The text and scores are saved, the audio is not.
 */
export async function POST(request: Request, { params }: { params: Promise<{ practiceId: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let user: Awaited<ReturnType<typeof requireFeature>>;
  try {
    user = await requireFeature("ai");
  } catch (error) {
    const known = knownErrorResponse(error);
    if (known) return known;
    throw error;
  }

  const { practiceId } = await params;
  if (!UUID.test(practiceId)) return Response.json({ error: "Practice not found" }, { status: 404 });
  const [session] = await db
    .select({ id: speakingSessions.id })
    .from(speakingSessions)
    .where(
      and(
        or(eq(speakingSessions.id, practiceId), eq(speakingSessions.examId, practiceId)),
        eq(speakingSessions.userId, user.id),
        eq(speakingSessions.mode, "chat_practice"),
        eq(speakingSessions.status, "completed"),
      ),
    )
    .orderBy(desc(sql`${speakingSessions.report}->>'tache'`))
    .limit(1);
  if (!session) return Response.json({ error: "Practice not found" }, { status: 404 });

  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File)) return Response.json({ error: "Invalid audio" }, { status: 400 });
  if (audio.size > MAX_TURN_BYTES) return Response.json({ error: "Audio too large" }, { status: 413 });
  const wav = Buffer.from(await audio.arrayBuffer());
  if (!wavDurationSeconds(wav, PRONUNCIATION_SECONDS)) return Response.json({ error: "Invalid audio" }, { status: 400 });

  try {
    const result = await assessPronunciation(wav, null);
    if (!result) return Response.json({ error: "No speech detected" }, { status: 422 });
    const { transcript, ...assessment } = result;
    await db.insert(speakingTurns).values({ userId: user.id, sessionId: session.id, orderIndex: 0, role: "user", text: transcript, assessment });
    return Response.json(result);
  } catch (error) {
    return routeErrorResponse(error, { status: 502, message: "The recording could not be scored.", log: "speaking/pronunciation" });
  }
}
