import {
  getLastTcfPractice,
  getTcfLevelSummaries,
  getTcfMasteredCount,
  getTcfProgressOverview,
  getTcfReviewCount,
  listTcfSets,
  type TcfLevel,
} from "@/lib/actions/tcf";
import { LEVEL_ORDER, SKILL_LABELS } from "@/lib/tcf/display";
import { MistakesCard } from "./mistakes-card";
import { MockExamsCard } from "./mock-exams-card";
import { QuestionBankCard } from "./question-bank-card";
import { SmartReviewCard } from "./smart-review-card";

type TcfSkill = "listening" | "reading";

/** The official TCF section names stay French: they are the exam's own titles. */
export const SECTION_NAMES: Record<TcfSkill, string> = {
  listening: "Compréhension orale",
  reading: "Compréhension écrite",
};

/**
 * One TCF skill's home: question bank, smart review, mock exams and mistakes.
 * The route calls `tcfPracticePageGate()` first; `sampleOnly` is a guest on the free tests.
 */
export async function TcfSkillPage({ skill, sampleOnly }: { skill: TcfSkill; sampleOnly: boolean }) {
  const [summaries, sets, retryCount, masteredCount, progress, last] = await Promise.all([
    getTcfLevelSummaries(skill),
    listTcfSets(skill),
    getTcfReviewCount(skill),
    getTcfMasteredCount(skill),
    getTcfProgressOverview(skill),
    getLastTcfPractice(skill),
  ]);
  const progressByLevel = new Map(progress.byLevel.map((entry) => [entry.level, entry]));
  // Summaries are scoped (a guest sees the free tests only); set rows count every test, so a guest's
  // cell can say how much of the level the sample covers.
  const allByLevel = Object.fromEntries(
    LEVEL_ORDER.map((level) => [level, sets.reduce((total, set) => total + set.levelCounts[level], 0)]),
  ) as Record<TcfLevel, number>;
  const questionCount = summaries.reduce((total, s) => total + s.total, 0);

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header>
        <h1 className="text-[40px] leading-[1.05] tracking-[-0.03em] sm:text-[56px]">{SKILL_LABELS[skill]}</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          {SECTION_NAMES[skill]} · {questionCount} questions from A1 to C2
        </p>
      </header>

      <div className="mt-9 grid gap-5 md:grid-cols-[2fr_1fr]">
        <QuestionBankCard
          skill={skill}
          summaries={summaries}
          progressByLevel={progressByLevel}
          allByLevel={allByLevel}
          lastLevel={last?.level ?? null}
          sampleOnly={sampleOnly}
        />
        <SmartReviewCard />
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <MockExamsCard skill={skill} sets={sets} bySet={progress.bySet} />
        <MistakesCard skill={skill} toFix={retryCount} mastered={masteredCount} />
      </div>
    </div>
  );
}
