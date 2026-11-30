import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { MockExamsPage } from "../../_components/mock-exams-page";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Listening mock exams" };

export default async function ListeningExamsPage() {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  return <MockExamsPage skill="listening" />;
}
