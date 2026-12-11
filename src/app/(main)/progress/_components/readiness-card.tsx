import Link from "next/link";
import { BookOpenText, Headphones, Mic, Pencil, PenLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import type { ReadinessSummary, SkillReadiness } from "@/lib/actions/readiness";
import { HomeCard } from "../../_components/home-card";

const SKILL_META = {
  listening: { label: "Listening", icon: Headphones },
  reading: { label: "Reading", icon: BookOpenText },
  writing: { label: "Writing", icon: PenLine },
  speaking: { label: "Speaking", icon: Mic },
} as const;

function SkillTile({ skill, targetCefr }: { skill: SkillReadiness; targetCefr: CefrLevel | null }) {
  const meta = SKILL_META[skill.skill];
  const Icon = meta.icon;
  const isCefr = skill.label !== null && (CEFR_CHIP_CLASSES as Record<string, string>)[skill.label];
  const muted = skill.status !== "ok";

  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 rounded-[18px] bg-surface-muted px-5 py-4",
        muted && "opacity-80",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Icon className="h-4 w-4 text-accent" strokeWidth={1.8} aria-hidden="true" />
          {meta.label}
        </div>
        {targetCefr && isCefr && (
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            target {targetCefr}
          </span>
        )}
      </div>
      <div>
        <div>
          {skill.label ? (
            <span
              className={cn(
                "inline-block rounded-lg px-2.5 py-0.5 font-mono text-xl font-bold ring-1",
                isCefr ? CEFR_CHIP_CLASSES[skill.label as CefrLevel] : "bg-surface text-foreground ring-border/70",
              )}
            >
              {skill.label}
            </span>
          ) : (
            <span className="text-2xl font-bold text-subtle-foreground">—</span>
          )}
        </div>
        <p className="mt-2 text-xs leading-snug text-muted-foreground">{skill.detail}</p>
      </div>
    </div>
  );
}

/** "Am I ready?" — four-skill snapshot vs the study goal. Honest by design:
 *  no score predictions, sample sizes always visible. */
export function ReadinessCard({ summary }: { summary: ReadinessSummary }) {
  const { goal, skills } = summary;

  const subtitle =
    goal.targetClb !== null ? (
      <>
        Objective <span className="font-semibold text-foreground">CLB {goal.targetClb}</span>
        {goal.targetCefr && <> ≈ {goal.targetCefr}</>}
        {goal.daysLeft !== null && (
          <>
            {" · "}
            <span className={cn(goal.daysLeft < 60 && "font-semibold text-warning")}>
              exam in {goal.daysLeft} day{goal.daysLeft === 1 ? "" : "s"}
            </span>
          </>
        )}
      </>
    ) : (
      <Link href="/settings" className="font-medium text-accent hover:underline">
        Set your target CLB in Settings →
      </Link>
    );

  return (
    <HomeCard
      title="Readiness"
      subtitle={subtitle}
      href="/settings"
      actionIcon={Pencil}
      actionLabel="Edit study goal"
      actionVariant="subtle"
    >
      <div className="grid grid-cols-1 gap-3.5 px-6 pb-6 sm:grid-cols-2 sm:px-7 sm:pb-7 lg:grid-cols-4">
        {skills.map((s) => (
          <SkillTile key={s.skill} skill={s} targetCefr={goal.targetCefr} />
        ))}
      </div>
    </HomeCard>
  );
}
