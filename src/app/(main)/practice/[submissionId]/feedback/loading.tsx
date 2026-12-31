export default function FeedbackLoading() {
  return (
    <div className="mx-auto max-w-[1180px] animate-pulse space-y-6 px-5 py-8 sm:px-10 sm:py-12">
      <div className="space-y-3">
        <div className="h-4 w-24 rounded bg-surface-muted" />
        <div className="flex items-center gap-3">
          <div className="h-9 w-36 rounded-lg bg-surface-muted" />
          <div className="h-5 w-10 rounded-full bg-surface-muted" />
        </div>
        <div className="h-4 w-80 max-w-full rounded-lg bg-surface-muted" />
      </div>

      <div className="h-13 rounded-2xl bg-surface-muted" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="h-96 rounded-2xl bg-surface-muted" />
        <div className="h-96 rounded-2xl bg-surface-muted" />
      </div>
    </div>
  );
}
