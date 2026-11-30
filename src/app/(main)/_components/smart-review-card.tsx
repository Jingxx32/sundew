import { HomeCard } from "./home-card";

/** Entry only: the feature is not built yet, so the card links nowhere. */
export function SmartReviewCard() {
  return (
    <HomeCard title="Smart review" href={null}>
      <div className="mx-7 mb-7 grid flex-1 place-items-center rounded-[18px] border-2 border-dashed border-subtle-foreground/35 bg-[repeating-linear-gradient(135deg,var(--surface)_0_10px,var(--surface-muted)_10px_20px)] px-5 py-7 text-center">
        <div>
          <span className="inline-block rounded-full bg-warning-soft px-3 py-1 text-[13px] font-bold text-warning">Coming soon</span>
          <p className="mx-auto mt-3 max-w-[260px] text-[15px] leading-normal text-muted-foreground">
            AI turns the mistakes you keep making into review cards and new questions.
          </p>
        </div>
      </div>
    </HomeCard>
  );
}
