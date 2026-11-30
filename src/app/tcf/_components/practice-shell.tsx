/**
 * The drill and exam workspace: a white sidebar beside the question, full height under the
 * site header. Below `md` the sidebar stacks above the question. It bleeds over the TCF
 * layout's own padding so the sidebar reaches the window edge.
 */
export function PracticeShell({ sidebar, children }: { sidebar: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="-mx-4 -my-5 md:-mx-10 md:-my-10 md:grid md:min-h-[calc(100vh-var(--site-header-height))] md:grid-cols-[320px_1fr]">
      <aside className="flex flex-col gap-5 border-b border-border bg-surface p-5 md:sticky md:top-[var(--site-header-height)] md:h-[calc(100vh-var(--site-header-height))] md:overflow-hidden md:border-b-0 md:border-r md:p-6">
        {sidebar}
      </aside>
      <div className="min-w-0 px-4 py-6 md:px-12 md:py-8">
        <div className="mx-auto max-w-3xl">{children}</div>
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
