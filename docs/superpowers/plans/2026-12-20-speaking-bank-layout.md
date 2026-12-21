# Speaking Bank Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-lay out `/speaking/bank` as a sticky filter sidebar beside the prompt list, in the Writing bank's `PracticeShell` frame.

**Architecture:** `SpeakingBankView` keeps all filter state (unchanged logic) and renders `PracticeShell` with a new presentational `SpeakingBankSidebar` (filters in, callbacks out) and the list column. The page wraps the shell in the `/tcf` main padding so its negative margins line up.

**Tech Stack:** Next.js App Router, React client components, Tailwind, Radix popover `Dropdown`, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-20-speaking-bank-layout-design.md`

## Global Constraints

- Filter logic, sorting, search, `PAGE_SIZE`, `openSpeakingBankPrompt` / Simulate links: unchanged. Filter state stays client-side; `?tab=` stays the only URL param.
- Reuse `PracticeShell` (`src/app/tcf/_components/practice-shell.tsx`), `Dropdown*` + `dropdownItemVariants` (`@/components/ui/dropdown`), `FilterChip` (`@/components/ui/filter-chip`), `Button`. Do not change `PracticeShell`'s rendering for the Writing bank.
- Semantic colour tokens only. No UI tests (project preference).
- Verification: `npx tsc --noEmit && npx eslint src && npm test` (`npm run lint` has 74 pre-existing errors in gitignored `scripts/.tcf-cache/`).
- Commits: plain conventional-commit messages; no `Co-Authored-By` / "Generated with" trailers (CLAUDE.md).

## Review Focus

- Switching tab (T2 → T3 → Sets) resets category/tag/visible count exactly as `switchTab` does today; the sidebar shows only the controls that tab uses.
- Many categories (member T2: 11) must not push the interlocutor chips or search off the sticky sidebar; the category list scrolls inside it at `lg` and above.
- Below `lg`: categories and months render as a `Dropdown`, so the list starts within the first screen on a 375×812 viewport.
- Guest (`scope === "sample"`) still sees the guest notice, now at the top of the list column.
- Clearing a filter via its chip in the list header behaves like choosing `All` / `Any` in the sidebar (tag resets with category).

Each is checked in Task 2, step 4 (browser pass, desktop and mobile).

---

### Task 1: Sidebar frame, sidebar controls, list header

**Files:**
- Create: `src/app/(main)/speaking/bank/_components/speaking-bank-sidebar.tsx`
- Modify: `src/app/(main)/speaking/bank/_components/speaking-bank-view.tsx`
- Modify: `src/app/(main)/speaking/bank/page.tsx`

**Interfaces:**
- Produces:
  ```ts
  export type BankTab = "t2" | "t3" | "sets";
  export type BankRecency = "all" | "3m" | "6m";
  export type BankSort = "recent" | "frequent";
  export type CountedOption = { code: string; label: string; count: number; hint?: string };
  export function SpeakingBankSidebar(props: {
    tab: BankTab;
    counts: { t2: number; t3: number; sets: number };
    onTab: (tab: BankTab) => void;
    query: string; onQuery: (q: string) => void;
    sortBy: BankSort; onSort: (s: BankSort) => void;
    recency: BankRecency; onRecency: (r: BankRecency) => void;
    tagLabel: string;                 // "Interlocutor" (T2) | "Format" (T3)
    tags: CountedOption[]; tag: string; onTag: (code: string) => void;          // "all" = Any
    categories: CountedOption[]; categoryTotal: number; category: string; onCategory: (code: string) => void; // "all" = All
    months: CountedOption[]; monthTotal: number; month: string; onMonth: (code: string) => void;           // Sets tab
  }): JSX.Element
  ```
  Move the `Tab` / `Recency` / `SortBy` types out of the view into these exports.

- [ ] **Step 1: Page frame**

In `page.tsx`, drop the back link and `<header>`; render `<div className="px-4 py-5 md:px-10 md:py-10"><SpeakingBankView … /></div>` (same props). In the view, return `<PracticeShell sidebar={<SpeakingBankSidebar … />}>{list column}</PracticeShell>`.

- [ ] **Step 2: Sidebar**

Order and copy (spec §Sidebar): back link `Speaking` → `/speaking` (ChevronLeft, Writing sidebar's classes); `h1` `Speaking bank` with the Writing sidebar `h2` sizing (`text-2xl font-bold tracking-[-0.02em]`; keep it an `h1` since it is the page title); line `OPAL 2024–2026 · deduplicated`. Section switch: 3-column grid styled like the Writing Tâche nav (`rounded-[10px] border py-2 text-center text-[15px] font-bold`, active `border-foreground bg-foreground text-surface`), labels `Tâche 2` / `Tâche 3` / `Sets`, count below in `text-xs tabular-nums`, `role="tab"` + `aria-selected` as today. T2/T3 only: search input (existing classes, `rounded-[var(--radius-field)]`); a 2-column row of `Dropdown`s for sort (`Newest`, `Most frequent`) and recency (`All dates`, `Last 3 months`, `Last 6 months`), trigger styled like the Writing "All tasks" trigger at `h-9 text-sm`; `tagLabel` heading (`text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground`) over `FilterChip`s (`Any`, then `label · count`); `Category` heading over the category list. Category list at `lg`: `min-h-0 flex-1 overflow-y-auto` column of buttons, each `flex justify-between rounded-lg px-3 py-2 text-sm`, active `bg-accent-soft text-accent font-semibold`, count `tabular-nums`, `title={hint}`; first row `All` with `categoryTotal`. Sets tab: `Month` heading over the same list shape with `All months` / `monthTotal` then each month (`formatMonth(code)`, set count). Below `lg` the lists render as one `Dropdown` each (trigger shows the active label; items use `dropdownItemVariants`) — hide the list with `hidden lg:flex` and the dropdown with `lg:hidden`.

- [ ] **Step 3: List column header**

Top of the list column, in order: guest notice (unchanged copy, when `scope === "sample"`); error alert (unchanged); a row with `Tâche 2 · 331 prompts` / `Tâche 3 · 300 prompts` / `Exam sets · 113 sets` (counts = unfiltered totals for the tab; `text-lg font-bold`) on the left and the existing `Show English` toggle on the right. When category or tag is active (T2/T3): a row of removable chips (`FilterChip active` with an `X` icon; removing the category also resets tag) followed by `N of M` (`text-xs text-muted-foreground tabular-nums`). Remove the old tab row, filter block and `Showing X of Y prompts` line. Prompt cards, Load more, empty state and the sets accordion render as before; the Sets month comes from the sidebar instead of the `<select>`.

- [ ] **Step 4: Typecheck, lint, test**

Run: `npx tsc --noEmit && npx eslint src && npm test 2>&1 | grep -E "^ℹ (pass|fail)"`
Expected: no errors; `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/speaking/bank"
git commit -m "feat(speaking): move bank filters into a sidebar"
```

---

### Task 2: Prompt card meta line, browser check

**Files:**
- Modify: `src/app/(main)/speaking/bank/_components/speaking-bank-view.tsx` (`PromptCard`)

**Interfaces:**
- Consumes: Task 1's list column.

- [ ] **Step 1: Meta line**

Replace the card's pill labels with one line: left `<p className="min-w-0 truncate text-[13px] text-muted-foreground">` joining category label, tag label and scenario title with ` · ` (skip missing parts); right, unchanged `Practiced N×` badge and the `timesSeen× · formatMonth(lastSeen)` text (plain `text-[13px] tabular-nums text-muted-foreground`, keep its `Seen in:` `title`). French prompt text `text-base leading-relaxed`; footer unchanged.

- [ ] **Step 2: Typecheck, lint, test**

Run: `npx tsc --noEmit && npx eslint src && npm test 2>&1 | grep -E "^ℹ (pass|fail)"`
Expected: no errors; `ℹ fail 0`.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/speaking/bank/_components/speaking-bank-view.tsx"
git commit -m "style(speaking): one-line meta on bank prompt cards"
```

- [ ] **Step 4: Browser check (desktop 1211px wide and `mobile` preset)**

On `http://localhost:3000/speaking/bank` as the demo guest: screenshot each tab; confirm the first prompt card is above the fold; pick a category then an interlocutor, confirm `N of M` and that removing the category chip resets both; switch tabs and confirm filters reset; Sets month list filters sets; at the mobile preset the category and month lists are dropdowns. Reset the viewport to `desktop` afterwards. Paste screenshots and the observed counts to the user; the member view (11 categories, sidebar scroll) is checked by the user in their own browser.
