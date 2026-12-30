import Link from "next/link";
import { getTcfSetQuestions } from "@/lib/actions/tcf";
import { getTcfQuestionNotes } from "@/lib/actions/settings";
import { ExamRunner } from "../_components/exam-runner";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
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
  const [questions, questionNotes] = await Promise.all([getTcfSetQuestions(skill, test), getTcfQuestionNotes()]);
  const requestedIndex = (parseInt(indexParam ?? "1", 10) || 1) - 1;
  const initialIndex = Math.min(Math.max(0, requestedIndex), Math.max(0, questions.length - 1));

  if (questions.length === 0) {
    return (
      <div className="mx-auto max-w-3xl rounded-[24px] border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
        <p className="text-xl text-foreground">Test {testLabel} not found.</p>
        <p className="mt-2 text-base text-muted-foreground">
          Choose another test from the{" "}
          <Link href={`/${skill}/exams`} className="text-accent underline-offset-2 hover:underline">
            mock exams
          </Link>{" "}
          list.
        </p>
      </div>
    );
  }

  return (
    <ExamRunner questions={questions} skill={skill} testNumber={test.testNumber} testLabel={testLabel} initialIndex={initialIndex} sampleOnly={sampleOnly} questionNotes={questionNotes} />
  );
}
