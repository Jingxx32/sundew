# Speaking Home Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Speaking home's three feature cards and prompt list with a Tâche-organised layout that mirrors the Writing home.

**Architecture:** One new server action, `getSpeakingHome()`, in `src/lib/actions/tcf-speaking.ts` returns everything the page needs in one call. The page renders three local components: a task-practice hero (Quick start + Tâche 1/2/3 tiles), an Exam sets card, and a Recent practice card, all built from the shared `HomeCard` / `StatTile` / `BigNumber` primitives.

**Tech Stack:** Next.js App Router (async server components), Drizzle ORM on Postgres, Tailwind, lucide-react, `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-20-speaking-home-layout-design.md`

## Global Constraints

- Layout and spacing copy the Writing home: page wrapper `mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12`, card stack `mt-9 space-y-5`, pair row `grid gap-5 lg:grid-cols-2`.
- Reuse `HomeCard`, `StatTile`, `BigNumber` from `src/app/(main)/_components/home-card.tsx` and `Button` from `@/components/ui/button`. Semantic colour tokens only.
- Every export in `src/lib/actions/tcf-speaking.ts` calls `requireFeature("speaking")`.
- No schema or migration changes. No UI/navigation tests (project preference).
- Out of scope: `/speaking/bank` and `/speaking/task-2` layouts.
- Commits: plain conventional-commit messages, no `Co-Authored-By` / "Generated with" trailers (CLAUDE.md).

## Review Focus

- A guest with TCF scope `sample` must see counts for the free sets only (e.g. 10 / 10 on T2 in the demo workspace), matching the bank's tab counts.
- Scope `none` (guest, free sets closed): T2/T3 tiles render without counts or progress bars and still link to the bank; Quick start falls back to "Browse Tâche 2"; Exam sets shows `—`.
- A user who practised every in-scope T2 prompt still gets a Quick start link (falls back to any in-scope T2 prompt).
- A simulation the user abandoned (session still `active`) shows in Recent practice but does not count as practised.
- No Tâche 1 row in `speaking_prompts`: the Tâche 1 tile renders as a plain, non-link tile.

All five are checked by the browser pass in Task 3, step 5 (no UI tests in this project).

---

### Task 1: `getSpeakingHome()` action

**Files:**
- Modify: `src/lib/actions/tcf-speaking.ts` (add types + action; remove `getSpeakingBankSummary` and `SpeakingBankSummary` once Task 3 drops their only consumer — do it in Task 3)
- Modify: `src/lib/access/guard-coverage.test.ts` (add one `WHOLE_FILES` entry)

**Interfaces:**
- Produces:
  ```ts
  export type SpeakingRecentItem = {
    sessionId: string;
    mode: "simulation" | "script_practice";
    status: "active" | "completed" | string; // speakingSessionStatusEnum value
    title: string;            // simulation: scenarioSnapshot.title; lab: prompt.context ?? prompt.prompt
    promptId: string | null;
    startedAt: Date;
    overall: number | null;   // lab only: round((scores->>'overall')::numeric); null otherwise
  };
  export type SpeakingHome = {
    scope: TcfAccess;
    taches: Array<{ tache: 2 | 3; total: number; practiced: number }>; // always both, in order 2, 3
    tache1PromptId: string | null;   // oldest speaking_prompts row with task = 1
    setsTotal: number;
    newestMonth: string | null;      // "YYYY-MM"
    quickStartTaskId: string | null; // random unpracticed in-scope T2; any in-scope T2 if none left; null if none
    recent: SpeakingRecentItem[];    // latest 4 of the user's sessions, both modes, startedAt desc
  };
  export async function getSpeakingHome(): Promise<SpeakingHome>
  ```

- [ ] **Step 1: Add the guard test entry**

In `WHOLE_FILES` add `{ file: "src/lib/actions/tcf-speaking.ts", feature: "speaking" }`.

- [ ] **Step 2: Run it to confirm the existing file already passes**

Run: `npm test 2>&1 | grep -E "tcf-speaking|# (pass|fail)"`
Expected: the new `tcf-speaking.ts: every export is gated on speaking` case passes; `# fail 0`.

- [ ] **Step 3: Implement `getSpeakingHome()`**

Approach, reusing the file's existing helpers:
- `user = await requireFeature("speaking")`; `scope = tcfAccessFor(user.access, guestTcfSampleEnabled())`; `allowedIds = await allowedTaskIdsForScope(scope)`.
- In-scope bank tasks: same `taskWhere` as `listSpeakingBankData` (canonical rows, `inArray` when `allowedIds` is set); select only `id`, `tache`. Skip the query when scope is `none` or `allowedIds` is empty.
- Practised ids: the `practicedRows` join from `listSpeakingBankData` (`speaking_prompts.tcf_speaking_task_id` × the user's `completed` sessions), `selectDistinct` on the task id. `practiced` per Tâche = in-scope ids of that Tâche that are in this set.
- Sets: `tcf_speaking_sets` rows (only `free` when scope is `sample`; none when `none`); `newestMonth` = max `month`.
- `quickStartTaskId`: pick uniformly from unpractised in-scope T2 ids, else from all in-scope T2 ids.
- `tache1PromptId`: `speaking_prompts` where `task = 1`, order by `createdAt`, limit 1.
- `recent`: `speaking_sessions` for the user, left join `speaking_prompts` and `speaking_simulations` (on `sessionId`), order by `startedAt` desc, limit 4.
- Run independent queries with `Promise.all`, as the file does.

- [ ] **Step 4: Typecheck, lint, test**

Run: `npx tsc --noEmit && npm run lint && npm test 2>&1 | grep -E "# (pass|fail)"`
Expected: no type or lint errors; `# fail 0`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/tcf-speaking.ts src/lib/access/guard-coverage.test.ts
git commit -m "feat(speaking): add getSpeakingHome summary action"
```

---

### Task 2: Task practice hero

**Files:**
- Create: `src/app/(main)/speaking/_components/speaking-task-practice-card.tsx`

**Interfaces:**
- Consumes: `SpeakingHome["taches"]`, `tache1PromptId`, `quickStartTaskId` from Task 1.
- Produces:
  ```ts
  export function SpeakingTaskPracticeCard(props: {
    taches: SpeakingHome["taches"];
    tache1PromptId: string | null;
    quickStartTaskId: string | null;
    canSimulate: boolean; // canUse(access, "ai") === true && simulationEnabled()
  }): JSX.Element
  ```

- [ ] **Step 1: Build the card**

Copy the structure and classes of `src/app/(main)/practice/_components/task-practice-card.tsx` (gradient Quick-start panel `sm:grid-cols-[300px_1fr]`, three tiles `md:grid-cols-3` with `gap-px bg-border`). Title: `Task practice · Train by task`. Tile copy (exact):

| Tâche | Line 1 (`text-sm font-semibold`) | Hint (`text-[13px]`) | Link |
|---|---|---|---|
| 1 | `Entretien dirigé · ~2 min` | `Questions about yourself, no prep` | `/speaking/<tache1PromptId>/script`; plain `div` when null |
| 2 | `Interaction · 2 min prep + 3:30` | `You ask the questions` | `/speaking/bank?tab=t2` |
| 3 | `Point de vue · 4:30` | `Defend an opinion, no prep` | `/speaking/bank?tab=t3` |

- T2/T3 show `practiced / total` and the progress bar exactly as Writing; when `total === 0`, omit both.
- Tâche 1 shows `Pronunciation lab` with an arrow in place of the count.
- Quick start panel: heading `Quick start`. When `canSimulate && quickStartTaskId`: body `A random Tâche 2 prompt you haven't practised, as a timed simulation.`, button `Simulate Tâche 2` → `/speaking/task-2?task=<id>`. Otherwise: body `Pick a Tâche 2 prompt from past exams and rehearse it.`, button `Browse Tâche 2` → `/speaking/bank?tab=t2`.

- [ ] **Step 2: Typecheck and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(main)/speaking/_components/speaking-task-practice-card.tsx"
git commit -m "feat(speaking): add Tâche task-practice card"
```

---

### Task 3: Rewire the Speaking page, Exam sets + Recent practice, cleanup

**Files:**
- Modify: `src/app/(main)/speaking/page.tsx` (rewrite body)
- Create: `src/app/(main)/speaking/_components/speaking-recent-card.tsx`
- Delete: `src/app/(main)/speaking/_components/prompt-list.tsx`
- Modify: `src/lib/actions/speaking.ts` (remove `listPromptsWithStats` / `PromptWithStats` if `grep -rn` finds no other consumer)
- Modify: `src/lib/actions/tcf-speaking.ts` (remove `getSpeakingBankSummary` / `SpeakingBankSummary` if unused)

**Interfaces:**
- Consumes: `getSpeakingHome()` (Task 1), `SpeakingTaskPracticeCard` (Task 2).
- Produces: `export function SpeakingRecentCard({ items }: { items: SpeakingRecentItem[] }): JSX.Element`

- [ ] **Step 1: Recent practice card**

`HomeCard` titled `Recent practice`, no `href`. Tiles copy the Writing "Recent feedback" tile (`@container`, `grid gap-3.5 @xl:grid-cols-2`, `rounded-[18px] bg-surface-muted p-5`, `line-clamp-2` title). Footer left: `Simulation` or `Pronunciation` · short date (`en-CA`, `month: "short", day: "numeric"`); footer right: `Score <overall>` for completed lab sessions, `In progress` for active sessions, otherwise `Open`. Link: simulation → `/speaking/sessions/<sessionId>`; lab → `/speaking/<promptId>/script` (plain tile if `promptId` is null). Empty state, inside the card padding: `No speaking practice yet. Start with Quick start above.`

- [ ] **Step 2: Rewrite `page.tsx`**

Keep `pageGate("speaking")`, `dynamic`, `metadata`. Fetch `getSpeakingHome()` and `requirePageUser()` in parallel. Header copies Writing's: `h1` `Speaking`; subtitle `Expression orale · <T2+T3 total> prompts · <setsTotal> exam sets` when the total is above 0, otherwise `Expression orale · Rehearse the exam interaction and refine your delivery`. Body: `SpeakingTaskPracticeCard`, then a `lg:grid-cols-2` row with the Exam sets card (`HomeCard` title `Exam sets`, `href="/speaking/bank?tab=sets"`, `actionLabel="Browse exam sets"`, one `StatTile` label `Past exam sets`: `BigNumber` `setsTotal` (or `—` when 0) and `Newest: <formatMonth(newestMonth)>`) and `SpeakingRecentCard`. If `canUse(user.access, "ai") !== true`, put `<MembersOnlyNote feature="ai" />` under the hero, as the old page did.

- [ ] **Step 3: Remove dead code**

Delete `prompt-list.tsx`. `grep -rn "listPromptsWithStats\|PromptWithStats\|getSpeakingBankSummary\|SpeakingBankSummary" src` — remove each symbol with no remaining consumer.

- [ ] **Step 4: Typecheck, lint, test**

Run: `npx tsc --noEmit && npm run lint && npm test 2>&1 | grep -E "# (pass|fail)"`
Expected: clean; `# fail 0`.

- [ ] **Step 5: Real-data browser check**

On the running dev server (`http://localhost:3000/speaking`) as the demo guest: screenshot the page; confirm T2/T3 totals equal the bank tab counts on `/speaking/bank` (demo: 10 and 10), Exam sets shows the free-set count (demo: 2), the Tâche 1 tile opens the script page, Quick start reads `Browse Tâche 2`. Practised counts cannot be produced in the pane (no microphone), so check them with a read-only query instead: for the demo user and for the user's own account, count distinct `speaking_prompts.tcf_speaking_task_id` over that user's `completed` `speaking_sessions`, per Tâche, and compare with what `getSpeakingHome()` returns for them (log it once from the page during the check, then remove the log). Paste counts and screenshots to the user. Member view (331 / 300 / 113, `Simulate Tâche 2`) is checked by the user in their own signed-in browser.

- [ ] **Step 6: Commit**

```bash
git add -A "src/app/(main)/speaking" src/lib/actions/speaking.ts src/lib/actions/tcf-speaking.ts
git commit -m "feat(speaking): organise the Speaking home by Tâche"
```
