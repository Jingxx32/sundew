import { CATEGORY_STYLES } from "@/lib/category-styles";
import { ERROR_TAXONOMY } from "@/lib/taxonomy";
import type { ErrorCategory } from "@/lib/taxonomy";
import type { getDashboardStats } from "@/lib/actions/errors";

type Stats = Awaited<ReturnType<typeof getDashboardStats>>;

type Props = {
  stats: Stats;
};

export function StatCards({ stats }: Props) {
  const { totalSubmissions, totalErrors, activeDays, mostImprovedCategory } = stats;

  const mostImprovedCat = mostImprovedCategory as ErrorCategory | null;
  const mostImprovedLabel = mostImprovedCat
    ? (ERROR_TAXONOMY[mostImprovedCat]?.label ?? mostImprovedCat)
    : null;
  const mostImprovedStyle = mostImprovedCat ? CATEGORY_STYLES[mostImprovedCat] : null;

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <div className="rounded-[22px] border border-border bg-surface p-5 shadow-card sm:p-6">
        <p className="text-[38px] font-extrabold leading-none tracking-[-0.035em] tabular-nums text-foreground sm:text-[42px]">
          {totalSubmissions}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {totalSubmissions === 1 ? "writing attempt" : "writing attempts"}
        </p>
      </div>

      <div className="rounded-[22px] border border-border bg-surface p-5 shadow-card sm:p-6">
        <p className="text-[38px] font-extrabold leading-none tracking-[-0.035em] tabular-nums text-foreground sm:text-[42px]">
          {totalErrors}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {totalErrors === 1 ? "classified error" : "classified errors"}
        </p>
      </div>

      <div className="rounded-[22px] border border-border bg-surface p-5 shadow-card sm:p-6">
        <p className="text-[38px] font-extrabold leading-none tracking-[-0.035em] tabular-nums text-foreground sm:text-[42px]">
          {activeDays}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {activeDays === 1 ? "day" : "days"} with practice
        </p>
      </div>

      <div className="flex flex-col justify-between rounded-[22px] border border-border bg-surface p-5 shadow-card sm:p-6">
        {mostImprovedLabel && mostImprovedStyle ? (
          <>
            <div>
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${mostImprovedStyle.chip}`}
              >
                {mostImprovedLabel}
              </span>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">Most improved vs. last month</p>
          </>
        ) : (
          <>
            <p className="text-[38px] font-extrabold leading-none tracking-[-0.035em] tabular-nums text-subtle-foreground sm:text-[42px]">
              —
            </p>
            <p className="mt-2 text-sm text-muted-foreground">Not enough data yet</p>
          </>
        )}
      </div>
    </div>
  );
}
