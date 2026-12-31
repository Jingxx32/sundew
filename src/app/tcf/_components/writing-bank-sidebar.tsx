"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dropdown, DropdownClose, DropdownContent, DropdownTrigger, dropdownItemVariants } from "@/components/ui/dropdown";
import { FilterChip } from "@/components/ui/filter-chip";
import { TACHES, TACHE_RULES, type ScenarioCategory, type Tache } from "@/lib/tcf-writing/constants";
import { bankHref, type BankFilter } from "@/lib/tcf-writing/bank-href";
import { SidebarStat } from "./practice-shell";

/** One entry of the sidebar list: a task, or in a category a scenario (opening `id`, its first task). */
export type BankItem = { id: string; done: boolean; title?: string };

/** Practice by category: each category's scenario counts and, in one category, its tags. */
export type BankCategories = {
  categories: Array<ScenarioCategory & { total: number; done: number }>;
  tags: Array<{ code: string; label: string; total: number }>;
  totalTasks: number;
  untagged: number;
};

/** Every task of one Tâche as a numbered grid, or one category's scenarios as a titled list. */
export function WritingBankSidebar({
  tache,
  items,
  currentIndex,
  filter,
  categories,
}: {
  tache: Tache;
  items: BankItem[];
  currentIndex: number;
  filter: BankFilter;
  categories: BankCategories | null;
}) {
  const router = useRouter();
  // Below md the list sits above the task, so it starts closed.
  const [listOpen, setListOpen] = useState(false);
  const rules = TACHE_RULES[tache];
  const done = items.filter((item) => item.done).length;
  const current = filter && categories?.categories.find((category) => category.code === filter.category);
  const noun = filter ? "Scenario" : "Task";

  return (
    <>
      <div>
        <Link href="/practice" className="flex w-fit items-center gap-1 rounded text-[15px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Writing
        </Link>
        <h1 className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">Writing bank</h1>
        <p className="mt-1 text-[15px] text-muted-foreground">
          Tâche {tache} · {rules.kind} · {rules.minWords}–{rules.maxWords} words
        </p>
      </div>

      <nav className="grid grid-cols-3 gap-1.5" aria-label="Tâches">
        {TACHES.map((tab) => (
          <Link
            key={tab}
            href={bankHref(tab, null)}
            aria-current={tab === tache ? "page" : undefined}
            className={cn(
              "rounded-[10px] border py-2 text-center text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
              tab === tache
                ? "border-foreground bg-foreground text-surface"
                : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
            )}
          >
            Tâche {tab}
          </Link>
        ))}
      </nav>

      <div className={cn("space-y-2.5", !categories && "lg:hidden")}>
        {/* Below lg the category and the task list share a row, so the task starts sooner. */}
        <div className={cn("grid gap-2.5 lg:grid-cols-1", categories && "grid-cols-2")}>
          {categories && (
            <Dropdown>
              <DropdownTrigger className="flex h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-field)] border border-border bg-surface px-4 text-[15px] font-semibold transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
                <span className="truncate">{current ? current.label : "All categories"}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </DropdownTrigger>
              <DropdownContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-[17rem]">
                <DropdownClose asChild>
                  <Link href={bankHref(tache, null)} className={dropdownItemVariants({ active: !filter })}>
                    <span className="flex-1">All categories</span>
                    <span className="tabular-nums">{categories.totalTasks}</span>
                  </Link>
                </DropdownClose>
                {categories.categories.map((category) => (
                  <DropdownClose asChild key={category.code}>
                    <Link
                      href={bankHref(tache, { category: category.code })}
                      className={dropdownItemVariants({ active: category.code === filter?.category })}
                    >
                      <span className="flex-1">
                        <span className="block">{category.label}</span>
                        <span className="block text-xs font-normal text-muted-foreground">{category.hint}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {category.done}/{category.total}
                      </span>
                    </Link>
                  </DropdownClose>
                ))}
                {categories.untagged > 0 && (
                  <p className="px-3 pb-1 pt-2 text-xs text-muted-foreground">
                    {categories.untagged} task{categories.untagged > 1 ? "s" : ""} not in a category yet
                  </p>
                )}
              </DropdownContent>
            </Dropdown>
          )}
          <button
            type="button"
            onClick={() => setListOpen((open) => !open)}
            aria-expanded={listOpen}
            className="flex h-10 items-center justify-between gap-2 rounded-[var(--radius-field)] border border-border bg-surface px-4 text-[15px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 lg:hidden"
          >
            <span className="truncate">
              {noun} {currentIndex + 1} <span className="font-medium text-muted-foreground">/ {items.length}</span>
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", listOpen && "rotate-180")} aria-hidden="true" />
          </button>
        </div>

        {filter && categories && categories.tags.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags">
            <FilterChip active={!filter.tag} onClick={() => router.push(bankHref(tache, { category: filter.category }))}>
              All
            </FilterChip>
            {categories.tags.map(({ code, label, total }) => (
              <FilterChip
                key={code}
                active={filter.tag === code}
                onClick={() => router.push(bankHref(tache, { category: filter.category, tag: code }))}
              >
                {label} · {total}
              </FilterChip>
            ))}
          </div>
        )}
      </div>

      {/* In a category the list needs the room; its header carries the counts. */}
      <div className={cn("hidden grid-cols-2 gap-2.5", !filter && "lg:grid")}>
        <SidebarStat label="Not done">{items.length - done}</SidebarStat>
        <SidebarStat label="Done">{done}</SidebarStat>
      </div>

      <div className={cn("min-h-0 flex-1 flex-col lg:flex", listOpen ? "flex max-h-[48dvh]" : "hidden")}>
        <div className="mb-2.5 hidden items-baseline justify-between text-sm text-muted-foreground lg:flex">
          <span className="font-semibold">{filter ? "Most often seen first" : "All tasks · newest first"}</span>
          <span className="whitespace-nowrap tabular-nums">{filter ? `${done}/${items.length} done` : items.length}</span>
        </div>
        <div className="-mr-1.5 min-h-0 flex-1 overflow-y-auto overscroll-contain p-0.5 pr-2">
          {filter ? (
            <div className="space-y-1.5">
              {items.map((item, index) => {
                const isCurrent = index === currentIndex;
                return (
                  <Link
                    key={item.id}
                    href={bankHref(tache, filter, item.id)}
                    onClick={() => setListOpen(false)}
                    aria-current={isCurrent ? "true" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-[10px] border px-3 py-2 text-left text-sm transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      isCurrent
                        ? "border-2 border-primary"
                        : item.done
                          ? "border-success/25 bg-success-soft"
                          : "border-border hover:border-primary/40",
                    )}
                  >
                    <span className={cn("w-5 shrink-0 font-semibold tabular-nums", isCurrent ? "text-primary" : "text-muted-foreground")}>
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 leading-snug">{item.title}</span>
                    {item.done && <Check className="h-4 w-4 shrink-0 text-success" aria-label="Done" />}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-[7px]">
              {items.map((item, index) => {
                const isCurrent = index === currentIndex;
                return (
                  <Link
                    key={item.id}
                    href={bankHref(tache, null, item.id)}
                    onClick={() => setListOpen(false)}
                    aria-label={`Task ${index + 1}${item.done ? ", done" : ""}`}
                    aria-current={isCurrent ? "true" : undefined}
                    className={cn(
                      "grid aspect-square place-items-center rounded-[10px] border text-[15px] font-semibold tabular-nums transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      isCurrent
                        ? "border-2 border-primary text-primary"
                        : item.done
                          ? "border-success/25 bg-success-soft text-success"
                          : "border-border text-foreground hover:border-primary/40",
                    )}
                  >
                    {index + 1}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="hidden flex-wrap gap-x-3.5 gap-y-1.5 text-[13px] text-muted-foreground lg:flex">
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border border-success bg-success-soft" aria-hidden="true" />
          Done
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[3px] border-2 border-primary" aria-hidden="true" />
          Current
        </span>
      </div>
    </>
  );
}
