/** Entry only: the feature is not built yet, so it is a one-line note below the real cards. */
export function SmartReviewCard() {
  return (
    <section
      aria-label="Smart review"
      className="flex flex-col gap-2 rounded-[18px] border border-dashed border-subtle-foreground/35 px-6 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-7"
    >
      <span className="flex items-center gap-2.5">
        <span className="text-[15px] font-bold">Smart review</span>
        <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning">Coming soon</span>
      </span>
      <p className="text-[15px] text-muted-foreground">
        AI turns the mistakes you keep making into review cards and new questions.
      </p>
    </section>
  );
}
