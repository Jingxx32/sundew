import { getTcfLevelSummaries, getTcfQuestionById, getTcfScheduledDrillQuestions, type TcfLevel } from "@/lib/actions/tcf";
import { getTcfQuestionNotes, getTranscriptAlwaysShow } from "@/lib/actions/settings";
import { DrillRunner } from "../_components/drill-runner";
import { LEVEL_ORDER, SKILL_LABELS } from "@/lib/tcf/display";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "TCF question bank" };

/** The question bank: every question of one skill × level, opening on the first not done. */
export default async function TcfDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ skill?: string; level?: string; q?: string }>;
}) {
  const { locked, sampleOnly } = await tcfPracticePageGate();
  if (locked) return locked;
  const { skill: skillParam, level: levelParam, q } = await searchParams;
  let skill = (skillParam === "reading" ? "reading" : "listening") as "listening" | "reading";
  let level = (LEVEL_ORDER.includes(levelParam as TcfLevel) ? levelParam : "A2") as TcfLevel;

  // A `?q=<id>` deep link (e.g. from a vocabulary occurrence) may omit skill/level —
  // derive them from the question itself so we open its actual level. A copy from
  // another set opens the one question the level bank shows.
  let deepLinkId = q;
  if (q) {
    const target = await getTcfQuestionById(q);
    if (target) {
      skill = target.skill;
      level = target.level;
      deepLinkId = target.bankId;
    }
  }

  const [session, summaries, transcriptAlwaysShow, questionNotes] = await Promise.all([
    getTcfScheduledDrillQuestions(skill, level, "all"),
    getTcfLevelSummaries(skill),
    getTranscriptAlwaysShow(),
    getTcfQuestionNotes(),
  ]);
  const questions = session.questions;
  const statusById = new Map(session.learning.map((item) => [item.questionId, item.status]));
  const deepLinked = deepLinkId ? questions.findIndex((question) => question.id === deepLinkId) : -1;
  const firstNotDone = questions.findIndex((question) => (statusById.get(question.id) ?? "unseen") === "unseen");
  const initialIndex = deepLinked >= 0 ? deepLinked : Math.max(0, firstNotDone);
  const levels = summaries.filter((summary) => summary.total > 0).map((summary) => summary.level);

  if (questions.length === 0) {
    return (
      <div className="mx-auto max-w-3xl rounded-[24px] border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
        <p className="text-xl text-foreground">No questions for level {level}.</p>
        <p className="mt-2 text-base text-muted-foreground">
          Choose another level on the{" "}
          <Link href={`/${skill}`} className="text-accent underline-offset-2 hover:underline">
            {SKILL_LABELS[skill]}
          </Link>{" "}
          page.
        </p>
      </div>
    );
  }

  return (
    <DrillRunner
      // DrillRunner snapshots its question list on mount, so another level has to remount it.
      key={`${skill}:${level}`}
      questions={questions}
      learning={session.learning}
      skill={skill}
      level={level}
      levels={levels}
      transcriptAlwaysShow={transcriptAlwaysShow}
      initialIndex={initialIndex}
      sampleOnly={sampleOnly}
      questionNotes={questionNotes}
    />
  );
}
