export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageGate } from "@/lib/access/page-gate";
import { getStudyGoal } from "@/lib/actions/settings";
import { getSpeakingExam } from "@/lib/actions/tcf-speaking";
import { PracticeResult } from "../../_components/practice-result";

export const metadata: Metadata = { title: "Mock exam with Claude" };

/** What Claude saved of one speaking mock exam. */
export default async function SpeakingExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const { examId } = await params;
  const [exam, { timeZone }] = await Promise.all([getSpeakingExam(examId), getStudyGoal()]);
  if (!exam) notFound();

  const { takenAt, mark, taches, review, recordingSessionId, pronunciation } = exam;
  return (
    <PracticeResult
      kind="exam"
      title="Mock exam with Claude"
      subtitle={new Intl.DateTimeFormat("en-CA", { timeZone, month: "long", day: "numeric" }).format(takenAt)}
      mark={mark}
      taches={taches}
      review={review}
      sessionId={recordingSessionId}
      pronunciation={pronunciation}
    />
  );
}
