import {
  BarChart3,
  BookA,
  BookOpen,
  Headphones,
  Library,
  ListChecks,
  Mic,
  NotebookPen,
  PenLine,
  Repeat,
  Settings,
  Sun,
  Ticket,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import type { FeatureKey } from "@/lib/access/features";

export type NavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  matches: (pathname: string) => boolean;
  /** A guest who can't use this feature sees the item with a Preview badge. */
  feature?: FeatureKey;
};

export type Skill = "listening" | "reading" | "writing" | "speaking";

export type SkillNavigationItem = NavigationItem & { skill: Skill };

const within = (...segments: string[]) => (pathname: string) =>
  segments.some((segment) => pathname === segment || pathname.startsWith(`${segment}/`));

/** Today dashboard & review sessions: the header's leading primary tab. */
export const TODAY_NAVIGATION: NavigationItem = {
  href: "/today",
  label: "Today",
  icon: Sun,
  matches: within("/today", "/review"),
};

/** The four TCF skills: the header's primary tabs. Each tab owns its sub-routes. */
export const SKILL_NAVIGATION: SkillNavigationItem[] = [
  { skill: "listening", href: "/listening", label: "Listening", icon: Headphones, matches: within("/listening") },
  { skill: "reading", href: "/reading", label: "Reading", icon: BookOpen, matches: within("/reading") },
  { skill: "writing", href: "/practice", label: "Writing", icon: PenLine, matches: within("/practice"), feature: "writing" },
  { skill: "speaking", href: "/speaking", label: "Speaking", icon: Mic, matches: within("/speaking"), feature: "speaking" },
];

export const TOOLS_NAVIGATION: NavigationItem[] = [
  { href: "/vocabulary", label: "Vocabulary", icon: BookA, matches: within("/vocabulary") },
  { href: "/notebook", label: "Notebook", icon: NotebookPen, matches: within("/notebook") },
  { href: "/conjugation", label: "Conjugation", icon: Repeat, matches: within("/conjugation") },
  { href: "/quiz", label: "Quiz & cloze", icon: ListChecks, matches: within("/quiz"), feature: "quiz" },
  { href: "/library", label: "Library", icon: Library, matches: within("/library", "/documents") },
];

export const ME_NAVIGATION: NavigationItem[] = [
  { href: "/progress", label: "Progress", icon: BarChart3, matches: within("/progress") },
  { href: "/settings", label: "Settings", icon: Settings, matches: within("/settings") },
  { href: "/account", label: "Account", icon: UserRound, matches: within("/account") },
];

export const ADMIN_NAVIGATION: NavigationItem[] = [
  { href: "/admin/invites", label: "Invites", icon: Ticket, matches: within("/admin") },
];

export function isNavigationItemActive(item: NavigationItem, pathname: string) {
  return item.matches(pathname);
}

/**
 * The skill tab the current route belongs to; shared pages (dashboard, tools, account) light none.
 * Drill, exam and retry pages live under `/tcf` and name their skill in `?skill=`;
 * the TCF writing bank and exam runner live under `/tcf/writing` and belong to Writing.
 */
export function activeSkill(pathname: string, skillParam?: string | null): Skill | null {
  if (within("/tcf/writing")(pathname)) return "writing";
  if (within("/tcf")(pathname)) return skillParam === "listening" || skillParam === "reading" ? skillParam : null;
  return SKILL_NAVIGATION.find((item) => item.matches(pathname))?.skill ?? null;
}
