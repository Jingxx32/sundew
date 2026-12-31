import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The task above the answer; with `split`, side by side on wide screens so the Tâche 3
 * documents stay readable while writing.
 */
export function WritingSplit({ split, task, answer }: { split: boolean; task: ReactNode; answer: ReactNode }) {
  return (
    <div className={cn("grid grid-cols-1 gap-6", split && "xl:grid-cols-2 xl:items-start xl:gap-8")}>
      <div className="min-w-0 space-y-6">{task}</div>
      <div className={cn("min-w-0", split && "xl:sticky xl:top-[calc(var(--site-header-height)+2rem)]")}>{answer}</div>
    </div>
  );
}
