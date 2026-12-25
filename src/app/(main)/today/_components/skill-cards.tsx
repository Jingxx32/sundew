import Link from "next/link";
import { ArrowUpRight, BookOpen, Headphones, Mic, PenLine, type LucideIcon } from "lucide-react";
import type { TcfSkillCard, TodaySkills } from "@/lib/actions/today";
import { Button } from "@/components/ui/button";
import { levelBadgeStyle } from "@/lib/tcf/display";
import { HomeCard } from "../../_components/home-card";

type Action = { label: string; href: string; started: boolean };
type CardContent = {
  eyebrow: string;
  headline: React.ReactNode;
  action: Action | null;
  footnote: string | null;
  progress?: number;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;

function tcfContent(skill: "listening" | "reading", card: TcfSkillCard, day: (date: Date) => string): CardContent {
  const label = skill === "listening" ? "listening" : "reading";
  if (card.locked) {
    return {
      eyebrow: "Members only",
      headline: `TCF ${label} practice`,
      action: { label: "Preview", href: `/${skill}`, started: false },
      footnote: null,
    };
  }
  if (card.last) {
    const rawPct = card.total > 0 ? Math.round((card.tried / card.total) * 100) : 0;
    const progress = card.total > 0 ? Math.min(100, card.tried > 0 ? Math.max(2, rawPct) : 0) : undefined;
    return {
      eyebrow: "Last time",
      headline: (
        <span className="inline-flex items-center gap-2">
          <span
            style={levelBadgeStyle(card.last.level)}
            className="inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-bold tracking-normal"
          >
            {card.last.level}
          </span>
          <span>{day(card.last.at)}</span>
        </span>
      ),
      action: { label: `Continue ${card.last.level}`, href: `/tcf/drill?skill=${skill}&level=${card.last.level}`, started: true },
      footnote: `${card.tried.toLocaleString("en-CA")} of ${plural(card.total, "question")} tried`,
      progress,
    };
  }
  if (!card.startLevel) return { eyebrow: "Not started yet", headline: "No questions yet", action: null, footnote: null };
  return {
    eyebrow: "Not started yet",
    headline: `${plural(card.total, "question")}, A1 to C2`,
    action: { label: `Start with ${card.startLevel}`, href: `/tcf/drill?skill=${skill}&level=${card.startLevel}`, started: false },
    footnote: "Nothing tried yet",
  };
}

function writingContent(card: TodaySkills["writing"], day: (date: Date) => string): CardContent {
  if (card.locked) return { eyebrow: "Members only", headline: "AI feedback on your writing", action: { label: "See a sample", href: "/practice", started: false }, footnote: null };
  if (card.last) return { eyebrow: `Last piece · ${day(card.last.at)}`, headline: card.last.prompt, action: { label: "Write", href: "/practice", started: true }, footnote: plural(card.pieces, "piece") };
  if (card.aiLocked) return { eyebrow: "Not started yet", headline: "Write a short response · AI feedback is for members", action: { label: "Write", href: "/practice", started: false }, footnote: null };
  return { eyebrow: "Not started yet", headline: "Write a short response, get feedback", action: { label: "Write", href: "/practice", started: false }, footnote: null };
}

const SPEAKING_SESSION: Record<NonNullable<TodaySkills["speaking"]["last"]>["mode"], string> = {
  simulation: "TCF task simulation",
  script_practice: "Read-aloud practice",
  chat_practice: "Practice with Claude",
};

function speakingContent(card: TodaySkills["speaking"], day: (date: Date) => string): CardContent {
  if (card.locked) return { eyebrow: "Members only", headline: "Read aloud, get a pronunciation score", action: { label: "Preview", href: "/speaking", started: false }, footnote: null };
  if (card.last) {
    return {
      eyebrow: `Last session · ${day(card.last.at)}`,
      headline: SPEAKING_SESSION[card.last.mode],
      action: { label: "Practise", href: "/speaking", started: true },
      footnote: plural(card.sessions, "session"),
    };
  }
  if (card.aiLocked) return { eyebrow: "Record and play back", headline: "Read aloud · scoring is for members", action: { label: "Practise", href: "/speaking", started: false }, footnote: null };
  return { eyebrow: "Not started yet", headline: "Read aloud, get a score", action: { label: "Practise", href: "/speaking", started: false }, footnote: null };
}

function SkillCard({ title, icon: Icon, href, content }: { title: string; icon: LucideIcon; href: string; content: CardContent }) {
  return (
    <HomeCard
      title={
        <span className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <span className="text-[22px]">{title}</span>
        </span>
      }
      href={href}
      actionLabel={`Open ${title}`}
    >
      <div className="flex flex-1 flex-col px-6 pb-6 sm:px-7 sm:pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{content.eyebrow}</p>
        <p className="mt-2 line-clamp-2 text-[16px] font-semibold leading-snug">{content.headline}</p>
        {content.action && (
          <Button
            asChild
            variant={content.action.started ? "soft" : "outline"}
            className="mt-4 h-10 self-start px-4 text-sm"
          >
            <Link href={content.action.href}>
              {content.action.label}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
        {content.footnote && (
          <div className="mt-auto pt-5">
            {content.progress !== undefined && (
              <div className="mb-2 h-1 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                <div className="h-full rounded-full bg-primary/75" style={{ width: `${content.progress}%` }} />
              </div>
            )}
            <p className="text-[13px] tabular-nums text-muted-foreground">{content.footnote}</p>
          </div>
        )}
      </div>
    </HomeCard>
  );
}

/** The four skills, each picking up where the learner left off. */
export function SkillCards({ skills, timeZone }: { skills: TodaySkills; timeZone: string }) {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, month: "short", day: "numeric" });
  const day = (date: Date) => format.format(date);
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      <SkillCard title="Listening" icon={Headphones} href="/listening" content={tcfContent("listening", skills.listening, day)} />
      <SkillCard title="Reading" icon={BookOpen} href="/reading" content={tcfContent("reading", skills.reading, day)} />
      <SkillCard title="Writing" icon={PenLine} href="/practice" content={writingContent(skills.writing, day)} />
      <SkillCard title="Speaking" icon={Mic} href="/speaking" content={speakingContent(skills.speaking, day)} />
    </div>
  );
}
