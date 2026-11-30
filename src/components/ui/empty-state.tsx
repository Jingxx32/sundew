import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const iconTile = cva("flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[16px]", {
  variants: {
    tone: {
      soon: "bg-warning-soft text-warning",
      none: "bg-surface-muted text-subtle-foreground",
      error: "bg-danger-soft text-danger",
    },
  },
});

export interface EmptyStateProps {
  /** Amber = on the way, grey = there is none, red = something broke. */
  tone: "soon" | "none" | "error";
  icon: React.ReactNode;
  title: string;
  /** One sentence. */
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ tone, icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-[18px]", className)}>
      <span className={iconTile({ tone })} aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-bold text-foreground">{title}</p>
        {children ? <p className="mt-1 text-[15px] leading-normal text-muted-foreground">{children}</p> : null}
      </div>
      {action ? <div className="ml-auto shrink-0">{action}</div> : null}
    </div>
  );
}
