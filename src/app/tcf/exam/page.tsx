import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getTcfSetQuestions } from "@/lib/actions/tcf";
import { ExamRunner } from "../_components/exam-runner";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { SKILL_LABELS } from "@/lib/tcf/display";
import { parseTcfTestLabel, tcfTestLabel } from "@/lib/tcf/test-label";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "TCF mock exam" };

export default async function TcfExamPage({
  searchParams,
}: {
  searchParams: Promise<{ skill?: string; test?: string; i?: string }>;
}) {
  const { locked, sampleOnly } = await tcfPracticePageGate();
  if (locked) return locked;
  const { skill: skillParam, test: testParam, i: indexParam } = await searchParams;
  const skill = (skillParam === "reading" ? "reading" : "listening") as "listening" | "reading";
  // `?test=G-1` is a free set, `?test=1` a member set; a guest's default is G-1.
  const test = parseTcfTestLabel(testParam) ?? { free: sampleOnly, testNumber: 1 };
  const testLabel = tcfTestLabel(test);

  // Out of a guest's scope, a test comes back empty and reads as not found.
  const questions = await getTcfSetQuestions(skill, test);
  const title = skill === "reading" ? "Compréhension écrite" : "Compréhension orale";
  const requestedIndex = (parseInt(indexParam ?? "1", 10) || 1) - 1;
  const initialIndex = Math.min(Math.max(0, requestedIndex), Math.max(0, questions.length - 1));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <Link
          href={`/${skill}`}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mb-3 w-fit"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {SKILL_LABELS[skill]}
        </Link>
        <h1 className="text-[30px] font-bold tracking-[-0.025em]">
          Test {testLabel} · {title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Exam mode · {questions.length} question{questions.length !== 1 ? "s" : ""} · answer, then finish to see
          your score
        </p>
      </div>

      {questions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
          <p className="text-xl text-foreground">Test {testLabel} not found.</p>
          <p className="mt-2 text-sm text-muted-foreground">Choose another test from the {SKILL_LABELS[skill]} page.</p>
        </div>
      ) : (
        <ExamRunner questions={questions} skill={skill} testNumber={test.testNumber} testLabel={testLabel} initialIndex={initialIndex} sampleOnly={sampleOnly} />
      )}
    </div>
  );
}
