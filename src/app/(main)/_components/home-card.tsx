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
  subtitle,
  href,
  actionIcon: ActionIcon = ArrowUpRight,
  actionLabel,
  actionVariant = "solid",
  className,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  href?: string | null;
  actionIcon?: LucideIcon;
  actionLabel?: string;
  actionVariant?: "solid" | "subtle";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-[24px] border border-border bg-surface shadow-card", className)}>
      <div className={cn("flex justify-between gap-4 px-6 py-5 sm:px-7 sm:py-6", subtitle ? "items-start" : "items-center")}>
        <div className="min-w-0">
          <h2 className="text-2xl font-bold leading-tight tracking-[-0.02em]">{title}</h2>
          {subtitle && <div className="mt-1.5 text-[15px] text-muted-foreground">{subtitle}</div>}
        </div>
        {href ? (
          <Link
            href={href}
            aria-label={actionLabel ?? (typeof title === "string" ? `Open ${title}` : "Open")}
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 sm:h-11 sm:w-11",
              actionVariant === "subtle"
                ? "bg-surface-muted text-muted-foreground hover:bg-foreground hover:text-surface"
                : "bg-foreground text-surface hover:bg-foreground/85",
            )}
          >
            <ActionIcon className="h-[18px] w-[18px] sm:h-5 sm:w-5" aria-hidden="true" />
          </Link>
        ) : href === null ? (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-subtle-foreground sm:h-11 sm:w-11" aria-hidden="true">
            <ArrowUpRight className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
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
