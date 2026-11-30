import { getTcfProgressOverview, listTcfSets } from "@/lib/actions/tcf";
import { MockExamList, type MockExamRow } from "./mock-exam-list";

/** `/{skill}/exams`: every mock test with its status. The route runs `tcfPracticePageGate()` first. */
export async function MockExamsPage({ skill }: { skill: "listening" | "reading" }) {
  const [sets, progress] = await Promise.all([listTcfSets(skill), getTcfProgressOverview(skill)]);
  const rows: MockExamRow[] = sets.map((set) => {
    const stats = progress.bySet[set.id];
    return {
      id: set.id,
      label: set.label,
      free: set.free,
      locked: set.locked,
      totalCount: set.totalCount,
      examRuns: stats?.examRuns ?? 0,
      lastExam: stats?.lastExam ? { ...stats.lastExam, answeredAt: stats.lastExam.answeredAt.toISOString() } : null,
      bestExam: stats?.bestExam ?? null,
    };
  });
  return <MockExamList skill={skill} rows={rows} />;
}
