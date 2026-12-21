# Speaking bank layout — sidebar filters, prompt list

Short design (small change). Approved approach: re-lay out `/speaking/bank`
(`src/app/(main)/speaking/bank/page.tsx` and `_components/speaking-bank-view.tsx`) as a
fixed left sidebar of filters beside the prompt list, using the Writing bank's
`PracticeShell`.

## Why

On the member view (331 Tâche 2 prompts, 11 categories) the first prompt card starts
about two-thirds down the first screen. Above it sit a tall header, the section tabs,
a search + date + sort row, two rows of category pills, and an interlocutor row. Each
card then carries three kinds of labels plus a count badge, so the French prompt does
not stand out.

## Goals / non-goals

- Goal: prompts start in the first screen; filters no longer push the list down.
- Goal: same frame as the Writing bank (`/tcf/writing/bank`): white sticky sidebar on
  the left, content on the right.
- Goal: categories stay visible with their counts (browsing by topic is the point).
- Non-goal: filter logic, sorting, search, practice flows (Pronunciation lab, Simulate
  Tâche 2), and the Tâche 3 card having one button. Unchanged.
- Non-goal: putting filter state in the URL (still client state; `?tab=` stays as is).
- Anti-goal: hiding categories behind a dropdown on desktop.

## Approaches considered

1. **Sidebar filters + list (picked).** Scales to 11 categories as a vertical list,
   frees the list column, matches the Writing bank. Cost: largest change; phones need
   a collapsed form.
2. One-row toolbar with Category / Interlocutor / Sort / Date dropdowns and removable
   chips. Compact, but categories and their counts are hidden in a menu.
3. Keep the stacked layout, tighten it (scrolling category row, merged date/sort).
   Smallest change; the filter block still takes two or three rows.

## Layout

```
┌ sidebar (white, sticky) ┐ ┌ list ─────────────────────────────────────┐
│ ‹ Speaking              │ │ Tâche 2 · 331 prompts         [Show English]│
│ Speaking bank           │ │ Housing & neighbours ✕   28 of 331          │
│ OPAL 2024–2026          │ │ ┌────────────────────────────────────────┐ │
│ [T2 331][T3 300][Sets]  │ │ │ Travel & holidays · A professional ·      │ │
│ Search…                 │ │ │ Booking at a travel agency    16× · Dec   │ │
│ [Newest ▾][All dates ▾] │ │ │ Je suis un(e) employé(e) dans une…        │ │
│ INTERLOCUTOR            │ │ │ English       [Pronunciation lab][Simulate]│ │
│ (Any)(A friend 131)…    │ │ └────────────────────────────────────────┘ │
│ CATEGORY                │ │ …                                            │
│  All              331   │ │              [Load more (301 remaining)]     │
│  Sport & culture   77   │ └──────────────────────────────────────────────┘
│  …  (scrolls inside)    │
└─────────────────────────┘
```

### Frame

- Use `PracticeShell` from `src/app/tcf/_components/practice-shell.tsx`. Its negative
  margins assume the `/tcf` layout's `<main>` padding (`px-4 py-5 md:px-10 md:py-10`);
  the `(main)` layout's `<main>` has none, so the bank page wraps the shell in a div
  with that padding. *(Builder's call: wrapper vs. a prop on the shell — keep the
  Writing bank's rendering unchanged either way.)*
- The page's current header (back link, eyebrow, 48px title, description) moves into
  the sidebar as the Writing bank does: back link `Speaking`, `h1` `Speaking bank`,
  one line `OPAL 2024–2026 · deduplicated`.

### Sidebar, top to bottom

1. Back link and title, as above.
2. Section switch: `Tâche 2`, `Tâche 3`, `Exam sets` as a 3-column button group styled
   like the Writing bank's Tâche nav, each with its count in small type.
3. Search field (T2/T3 only).
4. Sort (`Newest` / `Most frequent`) and recency (`All dates` / `Last 3 months` /
   `Last 6 months`) as two side-by-side `Dropdown`s (T2/T3 only).
5. Interlocutor (T2) / Format (T3) as `FilterChip`s with counts, `Any` first
   (T2/T3 only).
6. Category as a vertical list: `All` first, then each category with its count,
   active row highlighted, category hint as the row's `title`. This list takes the
   remaining height and scrolls inside the sidebar (T2/T3 only).
7. On `Exam sets`, items 3–6 are replaced by a vertical month list (`All months` then
   each month with its set count), replacing the `<select>`.

### List column

- Header row: `Tâche 2 · 331 prompts` (or `Exam sets · 113 sets`) on the left,
  `Show English` toggle on the right.
- When a category or interlocutor is active, a second row shows each as a removable
  chip plus `N of M`. This replaces the old `Showing X of Y prompts` line.
- The guest notice moves to the top of this column.
- Prompt card: one muted meta line `Category · Interlocutor · Scenario title` on the
  left, `16× · December 2026` on the right (keep its `Seen in:` tooltip and the
  `Practiced N×` badge); then the French prompt; then the existing footer (English
  toggle, Pronunciation lab, Simulate Tâche 2) unchanged.
- Empty state and `Load more` unchanged.
- Exam sets: the existing collapsible set cards, unchanged inside.

### Below `lg` (phones, portrait tablets)

The sidebar stacks above the list, as `PracticeShell` already does. The category list
becomes a `Dropdown` (like the Writing bank's "All tasks" selector) so the list is not
pushed below a long column; the month list on Exam sets does the same.

## Constraints

- Reuse `PracticeShell`, `Dropdown`, `FilterChip`, `Button`; semantic tokens only.
- Keep `speaking-bank-view.tsx` a client component; the sidebar and list may be split
  into local components in the same `_components/` folder.
- No UI tests (project preference). Verify with `npx tsc --noEmit`, `npx eslint src`,
  `npm test`, and the page in the browser at desktop and mobile widths.

## Left to the builder

- Exact sidebar spacing and the count styling in the section switch.
- Whether the meta line truncates or wraps on narrow widths.
