import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The skill home's card frame: a 24px title and, when the card leads somewhere, a round
 * dark arrow. `href === null` shows a muted ghost arrow for a card that links nowhere yet.
 * `actionIcon` / `actionLabel` replace the arrow and its "Open …" label (Today's Edit goal).
 */
export function HomeCard({
  title,
  href,
  actionIcon: ActionIcon = ArrowUpRight,
  actionLabel,
  className,
  children,
}: {
  title: React.ReactNode;
  href?: string | null;
  actionIcon?: LucideIcon;
  actionLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-[24px] border border-border bg-surface", className)}>
      <div className="flex items-center justify-between gap-4 px-7 py-6">
        <h2 className="text-2xl font-bold leading-tight tracking-[-0.02em]">{title}</h2>
        {href ? (
          <Link
            href={href}
            aria-label={actionLabel ?? (typeof title === "string" ? `Open ${title}` : "Open")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground text-surface transition-colors hover:bg-foreground/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2"
          >
            <ActionIcon className="h-5 w-5" aria-hidden="true" />
          </Link>
        ) : href === null ? (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-muted text-subtle-foreground" aria-hidden="true">
            <ArrowUpRight className="h-5 w-5" />
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** A grey inner tile: label on top, the number at the bottom. */
export function StatTile({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col justify-between gap-3.5 rounded-[18px] bg-surface-muted px-[22px] py-5", className)}>
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <div>{children}</div>
    </div>
  );
}

export function BigNumber({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("text-[56px] font-extrabold leading-none tracking-[-0.04em] tabular-nums", className)}>{children}</p>;
}
