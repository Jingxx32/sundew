import { NextRequest, NextResponse } from "next/server";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { quizPassages, quizSets, tcfQuestions, tcfSets } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { sampleSetCondition } from "@/lib/access/tcf-guard";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { getPrivateMediaUrl } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns a short-lived R2 URL only after the request passes app authentication. */
export async function GET(request: NextRequest) {
  const user = await requireUser();

  const path = request.nextUrl.searchParams.get("path");
  if (!path) return NextResponse.json({ error: "Missing media path." }, { status: 400 });
  // Speaking recordings require an asset-ID lookup and owner check. Do not sign
  // arbitrary paths, including legacy recordings once migrated from public/.
  if (/^\/?(?:media\/)?(?:private\/)?speaking\//.test(path)) {
    return NextResponse.json({ error: "Use authorized recording playback." }, { status: 403 });
  }

  if (!path.startsWith("/media/") || path.includes("..") || path.length > 1000) {
    return NextResponse.json({ error: "Media is unavailable." }, { status: 404 });
  }
  // Shared exam assets are available to approved learners; personal Quiz audio
  // must belong to the caller. Never sign an arbitrary private bucket object.
  // Guests on the TCF sample get only the assets of its test.
  const tcfScope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  const canQuiz = canUse(user.access, "quiz") === true;
  if (tcfScope === "none" && !canQuiz) return NextResponse.json({ error: "Invite only." }, { status: 403 });
  const [anyTcf, shared, owned] = await Promise.all([
    db.select({ id: tcfQuestions.id }).from(tcfQuestions)
      .where(or(eq(tcfQuestions.audioPath, path), eq(tcfQuestions.imagePath, path)))
      .limit(1),
    tcfScope !== "none"
      ? db.select({ id: tcfQuestions.id }).from(tcfQuestions)
          .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
          .where(and(
            or(eq(tcfQuestions.audioPath, path), eq(tcfQuestions.imagePath, path)),
            sampleSetCondition(tcfScope === "sample"),
          )).limit(1)
      : Promise.resolve([]),
    canQuiz
      ? db.select({ id: quizSets.id }).from(quizSets)
          .innerJoin(quizPassages, eq(quizPassages.setId, quizSets.id))
          .where(and(eq(quizSets.userId, user.id), eq(quizPassages.audioUrl, path))).limit(1)
      : Promise.resolve([]),
  ]);
  // Shared TCF exam assets must pass the TCF scope check; personal quiz rows may never unlock them.
  const authorized = anyTcf.length > 0 ? shared.length > 0 : owned.length > 0;
  if (!authorized) {
    return NextResponse.json({ error: "Media is unavailable." }, { status: 404 });
  }

  try {
    const url = await getPrivateMediaUrl(path);
    return NextResponse.json(
      { url },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Failed to create private media URL", error);
    return NextResponse.json({ error: "Media is unavailable." }, { status: 404 });
  }
}
