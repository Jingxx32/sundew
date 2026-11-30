import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { MockExamsPage } from "../../_components/mock-exams-page";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Reading mock exams" };

export default async function ReadingExamsPage() {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  return <MockExamsPage skill="reading" />;
}
