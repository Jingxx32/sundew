import type { Metadata } from "next";
import { listWritingSets } from "@/lib/actions/tcf-writing";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { WritingExamList } from "./_components/writing-exam-list";

export const metadata: Metadata = { title: "Writing mock exams" };

/** Every TCF writing mock exam set, newest month first, with the caller's status. */
export default async function WritingExamsPage() {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  const rows = await listWritingSets();
  return <WritingExamList rows={rows} />;
}
