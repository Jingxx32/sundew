import Link from "next/link";
import { ArrowUpRight, BookOpen, Headphones, Mic, PenLine, type LucideIcon } from "lucide-react";
import type { TcfSkillCard, TodaySkills } from "@/lib/actions/today";
import { Button } from "@/components/ui/button";
import { HomeCard } from "../../_components/home-card";

type Action = { label: string; href: string; started: boolean };
type CardContent = { eyebrow: string; headline: string; action: Action | null; footnote: string | null };

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;

function tcfContent(skill: "listening" | "reading", card: TcfSkillCard, day: (date: Date) => string): CardContent {
  const label = skill === "listening" ? "listening" : "reading";
  if (card.locked) return { eyebrow: "Members only", headline: `TCF ${label} practice`, action: { label: "Preview", href: `/${skill}`, started: false }, footnote: null };
  if (card.last) {
    return {
      eyebrow: "Last time",
      headline: `${card.last.level} · ${day(card.last.at)}`,
      action: { label: `Continue ${card.last.level}`, href: `/tcf/drill?skill=${skill}&level=${card.last.level}`, started: true },
      footnote: `${card.tried.toLocaleString("en-CA")} of ${plural(card.total, "question")} tried`,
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
  return { eyebrow: "Not started yet", headline: "Write a short response, get feedback", action: { label: "Write", href: "/practice", started: false }, footnote: null };
}

function speakingContent(card: TodaySkills["speaking"], day: (date: Date) => string): CardContent {
  if (card.locked) return { eyebrow: "Members only", headline: "Read aloud, get a pronunciation score", action: { label: "Preview", href: "/speaking", started: false }, footnote: null };
  if (card.last) {
    return {
      eyebrow: `Last session · ${day(card.last.at)}`,
      headline: card.last.mode === "simulation" ? "TCF task simulation" : "Read-aloud practice",
      action: { label: "Practise", href: "/speaking", started: true },
      footnote: plural(card.sessions, "session"),
    };
  }
  return { eyebrow: "Not started yet", headline: "Read aloud, get a score", action: { label: "Practise", href: "/speaking", started: false }, footnote: null };
}

function SkillCard({ title, icon: Icon, href, content }: { title: string; icon: LucideIcon; href: string; content: CardContent }) {
  return (
    <HomeCard
      title={<span className="flex items-center gap-2.5"><Icon className="h-5 w-5 text-accent" aria-hidden="true" />{title}</span>}
      href={href}
      actionLabel={`Open ${title}`}
    >
      <div className="flex flex-1 flex-col px-7 pb-7">
        <p className="text-sm font-semibold text-muted-foreground">{content.eyebrow}</p>
        <p className="mt-3 line-clamp-2 text-[17px] font-semibold leading-snug">{content.headline}</p>
        {content.action && (
          <Button asChild size="lg" variant={content.action.started ? "strong" : "outline"} className="mt-4 self-start">
            <Link href={content.action.href}>
              {content.action.label}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
        {content.footnote && <p className="mt-auto pt-5 text-[13px] tabular-nums text-subtle-foreground">{content.footnote}</p>}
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
