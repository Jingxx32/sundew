import { cn } from "@/lib/utils";

/**
 * The drill and exam workspace: a white sidebar beside the question, full height under the
 * site header from `lg` up. Below `lg` (phones & portrait tablets) the sidebar stacks
 * compactly above the question. `wide` expands the content container for two-column
 * reading passages and Tâche 3 dual-document prompts.
 */
export function PracticeShell({
  sidebar,
  wide = false,
  children,
}: {
  sidebar: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="-mx-4 -my-5 md:-mx-10 md:-my-10 lg:grid lg:min-h-[calc(100dvh-var(--site-header-height))] lg:grid-cols-[300px_1fr]">
      <aside className="flex flex-col gap-4 border-b border-border bg-surface p-4 sm:p-5 lg:sticky lg:top-[var(--site-header-height)] lg:h-[calc(100dvh-var(--site-header-height))] lg:gap-5 lg:overflow-hidden lg:border-b-0 lg:border-r lg:p-6">
        {sidebar}
      </aside>
      <div className="min-w-0 px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
        <div className={cn("mx-auto", wide ? "max-w-6xl" : "max-w-3xl")}>{children}</div>
      </div>
    </div>
  );
}

/** A grey sidebar tile: label over a 40px number. */
export function SidebarStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[14px] bg-surface-muted px-4 py-3.5">
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-[40px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">{children}</p>
    </div>
  );
}
