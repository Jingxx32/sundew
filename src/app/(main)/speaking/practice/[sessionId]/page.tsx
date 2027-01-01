export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { pageGate } from "@/lib/access/page-gate";
import { getStudyGoal } from "@/lib/actions/settings";
import { getChatPractice } from "@/lib/actions/tcf-speaking";
import { PracticeResult } from "../../_components/practice-result";

export const metadata: Metadata = { title: "Practice with Claude" };

/** What Claude saved of one untimed practice. A Tâche of a mock exam is shown with its exam. */
export default async function ChatPracticePage({ params }: { params: Promise<{ sessionId: string }> }) {
  const locked = await pageGate("speaking");
  if (locked) return locked;
  const { sessionId } = await params;
  const [practice, { timeZone }] = await Promise.all([getChatPractice(sessionId), getStudyGoal()]);
  if (practice?.examId) redirect(`/speaking/exams/${practice.examId}`);
  if (!practice?.report.review) notFound();

  const { practisedAt, promptFr, translationEn, report, pronunciation } = practice;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, month: "long", day: "numeric" }).format(practisedAt);
  return (
    <PracticeResult
      kind="practice"
      title="Practice with Claude"
      subtitle={`Tâche ${report.tache} · ${day}`}
      mark={report.rating?.mark ?? null}
      taches={[{ report, promptFr, translationEn }]}
      review={practice.report.review}
      practiceId={sessionId}
      pronunciation={pronunciation}
    />
  );
}
