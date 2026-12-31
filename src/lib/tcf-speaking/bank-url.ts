/** The speaking bank's filters as they appear in its URL. Only values that differ from the default are kept. */
export const BANK_TABS = ["t2", "t3", "sets"] as const;
export const BANK_SORTS = ["recent", "frequent"] as const;
export const BANK_RECENCIES = ["all", "3m", "6m"] as const;

export type BankTab = (typeof BANK_TABS)[number];
export type BankSort = (typeof BANK_SORTS)[number];
export type BankRecency = (typeof BANK_RECENCIES)[number];

export type BankFilters = {
  tab: BankTab;
  category: string;
  tag: string;
  recency: BankRecency;
  sortBy: BankSort;
  query: string;
  month: string;
};

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T {
  return allowed.find((option) => option === value) ?? allowed[0];
}

export function parseBankFilters(params: Pick<URLSearchParams, "get">): BankFilters {
  return {
    tab: oneOf(params.get("tab"), BANK_TABS),
    category: params.get("cat") ?? "all",
    tag: params.get("tag") ?? "all",
    recency: oneOf(params.get("date"), BANK_RECENCIES),
    sortBy: oneOf(params.get("sort"), BANK_SORTS),
    query: params.get("q") ?? "",
    month: params.get("month") ?? "all",
  };
}

/** `/speaking/bank` with these filters. */
export function bankHref(filters: Partial<BankFilters>): string {
  const params = new URLSearchParams();
  if (filters.tab && filters.tab !== BANK_TABS[0]) params.set("tab", filters.tab);
  if (filters.tab === "sets") {
    if (filters.month && filters.month !== "all") params.set("month", filters.month);
  } else {
    if (filters.category && filters.category !== "all") params.set("cat", filters.category);
    if (filters.tag && filters.tag !== "all") params.set("tag", filters.tag);
    if (filters.recency && filters.recency !== "all") params.set("date", filters.recency);
    if (filters.sortBy && filters.sortBy !== BANK_SORTS[0]) params.set("sort", filters.sortBy);
    if (filters.query?.trim()) params.set("q", filters.query.trim());
  }
  const search = params.toString();
  return search ? `/speaking/bank?${search}` : "/speaking/bank";
}

/** The bank link a lab or simulation page goes back to: `from` is a bank URL's query string. */
export function bankHrefFrom(from: string): string {
  return bankHref(parseBankFilters(new URLSearchParams(from)));
}
