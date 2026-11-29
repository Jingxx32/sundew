import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { TcfSkillPage } from "../_components/tcf-skill-page";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Listening" };

export default async function ListeningPage() {
  const { locked, sampleOnly } = await tcfPracticePageGate();
  if (locked) return locked;
  return <TcfSkillPage skill="listening" sampleOnly={sampleOnly} />;
}
