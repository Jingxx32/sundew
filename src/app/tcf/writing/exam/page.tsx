import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getWritingExam } from "@/lib/actions/tcf-writing";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { WritingExamRunner } from "../../_components/writing-exam-runner";

export const metadata: Metadata = { title: "TCF writing exam" };

/** A timed mock exam run; a handed-in run goes to its result. */
export default async function WritingExamPage({ searchParams }: { searchParams: Promise<{ attempt?: string }> }) {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  const { attempt } = await searchParams;
  const exam = attempt ? await getWritingExam(attempt) : null;

  if (!exam) {
    return (
      <div className="mx-auto max-w-3xl rounded-[24px] border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
        <p className="text-xl text-foreground">This exam was not found.</p>
        <p className="mt-2 text-base text-muted-foreground">
          Start one from the{" "}
          <Link href="/practice/exams" className="text-accent underline-offset-2 hover:underline">
            Mock exams
          </Link>{" "}
          list.
        </p>
      </div>
    );
  }
  if (exam.status !== "in_progress") redirect(`/practice/exams/${exam.attemptId}`);

  return <WritingExamRunner attemptId={exam.attemptId} set={exam.set} tasks={exam.tasks} />;
}
