"use client";

import Link from "next/link";
import { ChevronDown, ChevronLeft, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dropdown, DropdownClose, DropdownContent, DropdownTrigger, dropdownItemVariants } from "@/components/ui/dropdown";
import { FilterChip } from "@/components/ui/filter-chip";

export type BankTab = "t2" | "t3" | "sets";
export type BankRecency = "all" | "3m" | "6m";
export type BankSort = "recent" | "frequent";
export type CountedOption = { code: string; label: string; count: number; hint?: string };

const SORTS: Array<[BankSort, string]> = [
  ["recent", "Newest"],
  ["frequent", "Most reported"],
];
const RECENCIES: Array<[BankRecency, string]> = [
  ["all", "All dates"],
  ["3m", "Last 3 months"],
  ["6m", "Last 6 months"],
];

const HEADING = "text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground";
const TRIGGER =
  "flex h-9 w-full items-center justify-between gap-2 rounded-[var(--radius-field)] border border-border bg-surface px-3.5 text-sm font-semibold transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";

/** A small single-choice menu: the trigger shows the chosen label. */
function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}) {
  const current = options.find(([code]) => code === value)?.[1] ?? options[0][1];
  return (
    <Dropdown>
      <DropdownTrigger className={TRIGGER} aria-label={`${label}: ${current}`}>
        <span className="truncate">{current}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownTrigger>
      <DropdownContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-44">
        {options.map(([code, text]) => (
          <DropdownClose asChild key={code}>
            <button type="button" onClick={() => onChange(code)} className={dropdownItemVariants({ active: code === value })}>
              {text}
            </button>
          </DropdownClose>
        ))}
      </DropdownContent>
    </Dropdown>
  );
}

/**
 * A counted single-choice list ("All" first): a scrolling column from `lg` up, a menu below
 * `lg` so the prompts stay near the top of a phone screen.
 */
function CountedList({
  heading,
  allLabel,
  allCount,
  options,
  value,
  onChange,
}: {
  heading: string;
  allLabel: string;
  allCount: number;
  options: CountedOption[];
  value: string;
  onChange: (code: string) => void;
}) {
  const rows: CountedOption[] = [{ code: "all", label: allLabel, count: allCount }, ...options];
  const current = rows.find((row) => row.code === value) ?? rows[0];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 lg:min-h-48">
      <p className={cn(HEADING, "hidden lg:block")}>{heading}</p>

      <div className="lg:hidden">
        <Dropdown>
          <DropdownTrigger className={TRIGGER} aria-label={`${heading}: ${current.label}`}>
            <span className="truncate">{current.label}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </DropdownTrigger>
          <DropdownContent align="start" className="max-h-[60dvh] w-max min-w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] overflow-y-auto">
            {rows.map((row) => (
              <DropdownClose asChild key={row.code}>
                <button
                  type="button"
                  title={row.hint}
                  onClick={() => onChange(row.code)}
                  className={dropdownItemVariants({ active: row.code === current.code })}
                >
                  <span className="flex-1 text-left">{row.label}</span>
                  <span className="tabular-nums">{row.count}</span>
                </button>
              </DropdownClose>
            ))}
          </DropdownContent>
        </Dropdown>
      </div>

      <ul className="-mx-1 hidden min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1 lg:flex">
        {rows.map((row) => {
          const active = row.code === current.code;
          return (
            <li key={row.code}>
              <button
                type="button"
                title={row.hint}
                aria-pressed={active}
                onClick={() => onChange(row.code)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                  active ? "bg-accent-soft font-semibold text-accent" : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <span className="min-w-0 truncate">{row.label}</span>
                <span className="shrink-0 text-xs tabular-nums">{row.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The bank's filters: section switch, search, sort and date, interlocutor/format, category or month. */
export function SpeakingBankSidebar({
  tab,
  counts,
  onTab,
  query,
  onQuery,
  sortBy,
  onSort,
  recency,
  onRecency,
  tagLabel,
  tags,
  tagTotal,
  tag,
  onTag,
  categories,
  categoryTotal,
  category,
  onCategory,
  months,
  monthTotal,
  month,
  onMonth,
}: {
  tab: BankTab;
  counts: { t2: number; t3: number; sets: number };
  onTab: (tab: BankTab) => void;
  query: string;
  onQuery: (q: string) => void;
  sortBy: BankSort;
  onSort: (s: BankSort) => void;
  recency: BankRecency;
  onRecency: (r: BankRecency) => void;
  tagLabel: string;
  tags: CountedOption[];
  tagTotal: number;
  tag: string;
  onTag: (code: string) => void;
  categories: CountedOption[];
  categoryTotal: number;
  category: string;
  onCategory: (code: string) => void;
  months: CountedOption[];
  monthTotal: number;
  month: string;
  onMonth: (code: string) => void;
}) {
  const sections: Array<[BankTab, string, number]> = [
    ["t2", "Tâche 2", counts.t2],
    ["t3", "Tâche 3", counts.t3],
    ["sets", "Sets", counts.sets],
  ];

  // The category list fills what is left; on a short window it keeps a floor and the whole sidebar scrolls.
  return (
    <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 px-1 lg:gap-5 lg:overflow-y-auto">
      <div>
        <Link
          href="/speaking"
          className="flex w-fit items-center gap-1 rounded text-[15px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Speaking
        </Link>
        <h1 className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">Speaking bank</h1>
        <p className="mt-1 text-[15px] text-muted-foreground">Unofficial, third-party collection</p>
      </div>

      <div role="tablist" aria-label="Speaking bank sections" className="grid grid-cols-3 gap-1.5">
        {sections.map(([id, label, count]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onTab(id)}
              className={cn(
                "rounded-[10px] border py-2 text-center text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                active
                  ? "border-foreground bg-foreground text-surface"
                  : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
              )}
            >
              {label}
              <span className="block text-xs font-medium tabular-nums opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      {tab === "sets" ? (
        <CountedList heading="Month" allLabel="All months" allCount={monthTotal} options={months} value={month} onChange={onMonth} />
      ) : (
        <>
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                placeholder="Search prompts or English…"
                aria-label="Search prompts"
                className="h-9 w-full rounded-[var(--radius-field)] border border-border bg-surface pl-10 pr-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select label="Sort" value={sortBy} options={SORTS} onChange={onSort} />
              <Select label="Date" value={recency} options={RECENCIES} onChange={onRecency} />
            </div>
          </div>

          {/* Below lg the two filters sit side by side as menus; from lg up they are the chips and the list. */}
          <div className="grid grid-cols-2 gap-2 lg:contents">
            {tags.length > 0 && (
              <>
                <div className="lg:hidden">
                  <CountedList
                    heading={tagLabel}
                    allLabel={tagLabel}
                    allCount={tagTotal}
                    options={tags}
                    value={tag}
                    onChange={onTag}
                  />
                </div>
                <div className="hidden space-y-2 lg:block">
                  <p className={HEADING}>{tagLabel}</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={tagLabel}>
                    <FilterChip active={tag === "all"} onClick={() => onTag("all")}>
                      Any
                    </FilterChip>
                    {tags.map((t) => (
                      <FilterChip key={t.code} active={tag === t.code} onClick={() => onTag(tag === t.code ? "all" : t.code)}>
                        {t.label} · {t.count}
                      </FilterChip>
                    ))}
                  </div>
                </div>
              </>
            )}

            <CountedList
              heading="Category"
              allLabel="All categories"
              allCount={categoryTotal}
              options={categories}
              value={category}
              onChange={onCategory}
            />
          </div>
        </>
      )}
    </div>
  );
}
