# Writing Home Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-lay out the Writing home so it follows the Reading/Listening rhythm: hero, equal pair, full-width list, slim strip.

**Architecture:** Layout-only change inside `WritingHome` in `src/app/(main)/practice/page.tsx`. Reuse `HomeCard`, `FocusAreas`, `QuickWriteButton`; add one local `WriteYourOwnStrip` component under `practice/_components/`. No data, action, or query changes.

**Tech Stack:** Next.js App Router (server components), Tailwind with the project's semantic tokens, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-15-writing-home-layout-design.md`

## Global Constraints

- Semantic tokens only (`bg-surface`, `border-border`, `text-muted-foreground`…), never raw colours.
- Actions are pills (`Button`); cards stay rectangular (`rounded-[18px]` inner, `rounded-[24px]` HomeCard).
- Tier spacing matches `tcf-skill-page.tsx`: `mt-5` / `gap-5`, pairs at `md:grid-cols-2`.
- No new tests (project rule: no UI tests). Verification = `npx tsc --noEmit && npm run lint` + looking at the page.
- Commit messages: plain conventional commits, **no** Claude co-author / generated-with trailers.

## Review Focus

- Guest (AI locked): the strip's `QuickWriteButton` must still show `MembersOnlyNote` and not overflow the row.
- Member with no history: no Recent feedback card; Focus areas empty state still fills its half next to Mock exams.
- No TCF access (`exam` null) with no history: Focus areas alone, full width, under the full Write your own card.
- Mobile (<640px): strip stacks text above buttons; pair cards stack.
- Mock exams' "Sets completed" label no longer wraps at 1280px wide.

---

### Task 1: Write-your-own strip component

**Files:**
- Create: `src/app/(main)/practice/_components/write-your-own-strip.tsx`

**Interfaces:**
- Produces: `export function WriteYourOwnStrip(): JSX.Element` (server component, no props).

- [ ] **Step 1: Implement `WriteYourOwnStrip`**

`<section aria-label="Write your own">` with `rounded-[18px] border border-border bg-surface px-6 py-5 sm:px-7`, laid out `flex flex-col gap-4 md:flex-row md:items-center md:justify-between`.
Left: `<h2 className="text-[15px] font-bold">Write your own</h2>` and a `text-[15px] text-muted-foreground` line: "A quick prompt built around your recent blind spots, or a task anchored to something you read."
Right: `flex flex-wrap items-start gap-2.5` holding `<QuickWriteButton compact />` and `<Button asChild variant="soft"><Link href="/library">Open Library <ArrowUpRight …/></Link></Button>`.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit` — Expected: no errors.

### Task 2: Re-lay out `WritingHome`

**Files:**
- Modify: `src/app/(main)/practice/page.tsx` (the `WritingHome` function only)

**Interfaces:**
- Consumes: `WriteYourOwnStrip` from Task 1.

- [ ] **Step 1: Focus card** — remove the in-body "Writing error archive" `<Link>`; body becomes `<div className="flex flex-1 flex-col px-6 pb-6 sm:px-7 sm:pb-7"><FocusAreas areas={focusAreas} /></div>`. Header arrow (`href="/progress"`, `actionLabel="Writing error archive"`) stays.

- [ ] **Step 2: History card** — tile list always `md:grid-cols-2` (drop the `!exam` condition and the now-unused `cn` import if nothing else uses it).

- [ ] **Step 3: TCF branch (`exam` present)** — order:
  1. `TaskPracticeCard` (unchanged)
  2. `<div className="grid gap-5 md:grid-cols-2">{WritingExamsCard}{focus}</div>`
  3. `{history}`
  4. `{sampleTasks}` `{savedWriting}`
  5. `<WriteYourOwnStrip />`

  Container stays `mt-9 space-y-5` (was `space-y-6`, aligned to the skill page's `mt-5`).

- [ ] **Step 4: Non-TCF branch (`exam` null)** — order:
  1. `{guest && history}` `{sampleTasks}` `{savedWriting}` (unchanged lead for guests)
  2. `{writeYourOwn}` full card as hero
  3. Member with history: `<div className="grid gap-5 md:grid-cols-2">{history}{focus}</div>`; otherwise `{focus}` alone.

- [ ] **Step 5: Verify**

Run: `npx tsc --noEmit && npm run lint` — Expected: clean.
Then open `/practice` on the dev server at 1280px and 375px as the member account and as a guest; screenshot each and check every Review Focus line.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(main)/practice/page.tsx" "src/app/(main)/practice/_components/write-your-own-strip.tsx" docs/superpowers/specs/2026-12-15-writing-home-layout-design.md docs/superpowers/plans/2026-12-15-writing-home-layout.md
git commit -m "style(writing): align Writing home layout with Reading and Listening"
```
