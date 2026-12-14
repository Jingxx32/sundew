# Repeated-mistake card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When writing feedback is ready, show at most two of the essay's mistakes that the learner also made in earlier essays, at the top of the feedback page.

**Architecture:** A pure function chooses the reminders from error rows. A plain server module loads those rows for one learner and essay (it takes a `Dbx`, so it can run inside a transaction). A server action in `src/lib/actions/errors.ts` wraps it with `requireUser`. The feedback page renders a card from the result. Everything is computed when the page renders: no migration and no AI call.

**Tech Stack:** Next.js server components, Drizzle (postgres.js), `node:test` via `npm test`.

**Spec:** `docs/superpowers/specs/2026-12-13-repeated-mistake-card-design.md`

## Global Constraints

- **Earlier essays:**
  - the learner's submissions with `submittedAt` before this one and `feedbackStatus = 'ready'`;
  - only the most recent **10** count.
- **A repeated mistake:**
  - a leaf (`errors.subcategory`) that occurs in this essay and in **at least 2** earlier essays;
  - counted by essay, not by error;
  - "Nth essay" means N = earlier essays with the leaf + 1.
- **Which ones are shown:**
  - at most **2**, highest N first;
  - ties go to the leaf seen in the most recent earlier essay.
- **"This time"** shows this essay's `original` only (its first error of the leaf by `spanStart`).
  It never shows the correction, which stays behind the error card's "Show correction" click.
- **"Last time"** shows `original → correction` from the most recent earlier essay with the leaf
  (that essay's first error of the leaf by `spanStart`).
- **The rule** is the `rules` row's `descriptionEn` for the leaf, collapsed. If there is no row,
  the item shows without a rule.
- **Practice:** reuse `PracticeFromPatternButton` and `PatternPracticeLockedNote` from
  `src/app/(main)/progress/_components/top-patterns-action.tsx`.
- **Copy:** English. Card heading "Same slip again". Item line `<label> · <ordinal> essay`
  (3rd, 4th, …).
- **Nothing to show:** no card when nothing repeats, and no card while feedback is pending or
  failed.
- **No AI call on render.** No new table, no migration.
- **Project rules:**
  - never export a function that takes a `userId` from a `"use server"` file;
  - commits have no `Co-Authored-By` or "Generated with" trailers (CLAUDE.md);
  - no UI tests.
- **Branch:** start a feature branch from local `main`. It already holds the unpushed taxonomy
  commits, so do **not** push: the taxonomy rollout runs `db:seed-rules` before `main` is pushed.
- **Docs first:** before Task 1, commit this plan, the card spec and
  `docs/superpowers/specs/2026-12-13-ai-tutor-agent-design.md` (which the card spec cites) as
  `docs(feedback): design and plan for the repeated-mistake card`.
- **Production database:** `DATABASE_URL` in `.env` is production. The only database run in this
  plan is the rolled-back check in Task 2. Anything else that writes to it needs the user's
  go-ahead.
- **Checks:**
  - `npm run typecheck`
  - `npx eslint . --ignore-pattern 'scripts/.tcf-cache/**'` (`npm run lint` also lints the
    gitignored local cache and fails there)
  - `npm test`

## Review Focus

1. **Rows still holding a retired leaf key** (written by the old deployment around the
   migration) should count as their new leaf, so *liaison_elision* last month and *elision* now
   are one habit. Test in Task 1.
2. **One essay with several errors of the same leaf** counts once. Test in Task 1.
3. **An essay older than the 10 most recent** does not count, even if it shares the leaf. Test in
   Task 1. The query also limits to 10.
4. **Another learner's essays** never count. Every query is scoped by `userId`, and the Task 2
   check runs on the shared production data, where other users' errors exist.
5. **A leaf with no `rules` row** (between deploy and `db:seed-rules`) still shows its item,
   without the rule. Covered in Task 3's component: `rule` is nullable.

---

### Task 1: Choose the reminders (pure)

**Files:**
- Create: `src/lib/feedback/repeated-mistakes.ts`
- Test: `src/lib/feedback/repeated-mistakes.test.ts`

**Interfaces:**
- Produces:

```ts
export const EARLIER_ESSAY_LIMIT = 10;
export const MIN_EARLIER_ESSAYS = 2;
export const MAX_REMINDERS = 2;

export type MistakeRow = {
  submissionId: string;
  subcategory: string;
  original: string;
  correction: string;
  spanStart: number;
};

export type RepeatedMistake = {
  category: ErrorCategory;
  subcategory: ErrorSubcategory;
  label: string;          // ERROR_TAXONOMY label
  essayNumber: number;    // earlier essays with the leaf + 1
  thisTime: { original: string };
  lastTime: { original: string; correction: string };
};

/** earlierIds: earlier essays, newest first. */
export function pickRepeatedMistakes(input: {
  currentId: string;
  earlierIds: string[];
  rows: MistakeRow[];
}): RepeatedMistake[];
```

- [ ] **Step 1: Write the failing tests** in the style of `src/lib/taxonomy.test.ts`. Use a
  helper `row(submissionId, subcategory, original, spanStart = 0)`, with
  `correction = original + "!"`. Essays: current `"c"`, earlier `"e1"` (newest) … `"e12"`.

```ts
test("a leaf in this essay and in 2 earlier essays is the 3rd essay", () => {
  const r = pickRepeatedMistakes({ currentId: "c", earlierIds: ["e1", "e2"], rows: [
    row("c", "elision", "que il"), row("e1", "elision", "le arbre"), row("e2", "elision", "je ai"),
  ] });
  assert.deepEqual(r.map((m) => [m.subcategory, m.essayNumber, m.category]), [["elision", 3, "Orthography"]]);
  assert.deepEqual(r[0].thisTime, { original: "que il" });
  assert.deepEqual(r[0].lastTime, { original: "le arbre", correction: "le arbre!" });
});

test("only one earlier essay is not a repeat", () => {
  assert.deepEqual(pickRepeatedMistakes({ currentId: "c", earlierIds: ["e1", "e2"], rows: [
    row("c", "elision", "que il"), row("e2", "elision", "le arbre"),
  ] }), []);
});

test("several errors of one leaf in one essay count once", () => {
  assert.deepEqual(pickRepeatedMistakes({ currentId: "c", earlierIds: ["e1"], rows: [
    row("c", "accent", "tres"), row("e1", "accent", "a", 0), row("e1", "accent", "ou", 5), row("e1", "accent", "deja", 9),
  ] }), []);
});

test("at most 2, highest count first, ties to the most recent", () => {
  const r = pickRepeatedMistakes({ currentId: "c", earlierIds: ["e1", "e2", "e3", "e4"], rows: [
    row("c", "accent", "x"), row("c", "elision", "y"), row("c", "partitive", "z"),
    ...["e1", "e2", "e3", "e4"].map((e) => row(e, "accent", "a")),
    row("e3", "elision", "b"), row("e4", "elision", "b"),
    row("e1", "partitive", "d"), row("e2", "partitive", "d"),
  ] });
  assert.deepEqual(r.map((m) => [m.subcategory, m.essayNumber]), [["accent", 5], ["partitive", 3]]);
});

test("this time and last time are each essay's first error by position", () => {
  const r = pickRepeatedMistakes({ currentId: "c", earlierIds: ["e1", "e2"], rows: [
    row("c", "elision", "second", 20), row("c", "elision", "first", 3),
    row("e1", "elision", "late", 40), row("e1", "elision", "early", 1), row("e2", "elision", "old", 0),
  ] });
  assert.equal(r[0].thisTime.original, "first");
  assert.equal(r[0].lastTime.original, "early");
});

test("essays beyond the 10 most recent do not count", () => {
  const earlierIds = Array.from({ length: 12 }, (_, i) => `e${i + 1}`);
  assert.deepEqual(pickRepeatedMistakes({ currentId: "c", earlierIds, rows: [
    row("c", "elision", "que il"), row("e10", "elision", "a"), row("e11", "elision", "b"), row("e12", "elision", "c"),
  ] }), []);
});

test("a retired key counts as its new leaf", () => {
  const r = pickRepeatedMistakes({ currentId: "c", earlierIds: ["e1", "e2"], rows: [
    row("c", "elision", "que il"), row("e1", "liaison_elision", "le arbre"), row("e2", "elision", "je ai"),
  ] });
  assert.deepEqual(r.map((m) => [m.subcategory, m.essayNumber]), [["elision", 3]]);
});
```

- [ ] **Step 2: Run them to verify they fail**

  Run: `npx tsx --test src/lib/feedback/repeated-mistakes.test.ts`
  Expected: FAIL, because `./repeated-mistakes` does not exist.

- [ ] **Step 3: Implement `pickRepeatedMistakes`** in `src/lib/feedback/repeated-mistakes.ts`.
  - Normalise each row's subcategory through `RETIRED_SUBCATEGORIES` first.
  - Ignore rows whose normalised key is not a leaf: `categoryOfSubcategory` returns null.
  - Use only `earlierIds.slice(0, EARLIER_ESSAY_LIMIT)`.
  - Category comes from `categoryOfSubcategory`; label from `ERROR_TAXONOMY`.
  - The module must not import `@/lib/db`, so the test stays free of the database.

- [ ] **Step 4: Run the tests to verify they pass**

  Run: `npx tsx --test src/lib/feedback/repeated-mistakes.test.ts && npm test`
  Expected: 7 new tests pass, and the full suite stays green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/feedback/repeated-mistakes.ts src/lib/feedback/repeated-mistakes.test.ts
git commit -m "feat(feedback): pick the mistakes a learner repeats across essays"
```

---

### Task 2: Load them for one essay

**Files:**
- Create: `src/lib/feedback/repeated-mistakes-query.ts` (plain module, **not** `"use server"`)
- Modify: `src/lib/actions/errors.ts` (add one server action)

**Interfaces:**
- Consumes: `pickRepeatedMistakes`, `EARLIER_ESSAY_LIMIT`, `MistakeRow` and `RepeatedMistake`
  (Task 1); `Dbx` from `@/lib/account/delete`.
- Produces:

```ts
// src/lib/feedback/repeated-mistakes-query.ts
export type RepeatedMistakeWithRule = RepeatedMistake & { rule: { descriptionEn: string; examples: string[] } | null };
export async function loadRepeatedMistakes(userId: string, submissionId: string, dbx: Dbx = db): Promise<RepeatedMistakeWithRule[]>;

// src/lib/actions/errors.ts ("use server")
export async function getRepeatedMistakes(submissionId: string): Promise<RepeatedMistakeWithRule[]>;
```

- [ ] **Step 1: Implement `loadRepeatedMistakes`.** It runs four queries, all scoped by `userId`:
  1. The current submission's `submittedAt`. Return `[]` if it is not this user's submission.
  2. Earlier submission ids: `submittedAt <` the current one, `feedbackStatus = 'ready'`, newest
     first, `limit(EARLIER_ESSAY_LIMIT)`.
  3. Error rows for the current and earlier ids, as `MistakeRow`.
  4. `rules` rows whose id is a picked leaf.

  Return `pickRepeatedMistakes(...)` with each item's rule attached, or `null` when there is no row.

- [ ] **Step 2: Add `getRepeatedMistakes`** to `src/lib/actions/errors.ts`. It calls
  `requireUser()`, then `loadRepeatedMistakes(user.id, submissionId)`. This matches
  `getSubmissionWithFeedback`, which also uses `requireUser`, so guests can open the sample
  feedback.

- [ ] **Step 3: Check the query against the real database, rolled back.**
  - Write a one-off script in the session scratchpad, **not committed**, modelled on
    `scripts/sample-workspace/check.mts`.
  - Inside `db.transaction(async (tx) => …)` it:
    1. inserts a throwaway anonymous user and runs `seedSampleWorkspace(user.id, new Date(), tx)`;
    2. inserts a third `submissions` row for one of that user's seeded writing tasks:
       `contentFr` "Je pense que il pleut.", `feedbackStatus` "ready", `submittedAt` now;
    3. inserts one `errors` row on it: `elision`, `original` "que il", `correction` "qu'il";
    4. prints `loadRepeatedMistakes(user.id, thirdId, tx)` and the result for the newer seeded
       essay;
    5. throws to roll back.

  Run: `node --import tsx <scratchpad>/check-repeated.mts`
  Expected:
  - for the third essay, exactly one item: `elision`, `essayNumber` 3, `thisTime.original`
    "que il", `lastTime` taken from the newer sample essay's elision error;
  - for the newer sample essay, `[]`;
  - then "ROLLED BACK".

  If the sample author's own essays leak in, the count would be higher than 3; that means a query
  is missing its `userId` scope.

- [ ] **Step 4: Run the checks**

  Run: `npm run typecheck && npx eslint . --ignore-pattern 'scripts/.tcf-cache/**' && npm test`
  Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/lib/feedback/repeated-mistakes-query.ts src/lib/actions/errors.ts
git commit -m "feat(feedback): load repeated mistakes for an essay"
```

---

### Task 3: The card on the feedback page

**Files:**
- Create: `src/app/(main)/practice/[submissionId]/feedback/_components/repeated-mistakes-card.tsx`
- Modify: `src/app/(main)/practice/[submissionId]/feedback/page.tsx`

**Interfaces:**
- Consumes: `getRepeatedMistakes` and `RepeatedMistakeWithRule` (Task 2);
  `PracticeFromPatternButton({ category, subcategory })` and `PatternPracticeLockedNote()` from
  `src/app/(main)/progress/_components/top-patterns-action.tsx`.
- Produces: `RepeatedMistakesCard({ items }: { items: RepeatedMistakeWithRule[] })`, a server
  component that renders `null` when `items` is empty.

- [ ] **Step 1: Build `RepeatedMistakesCard`**, following the feedback page's own cards.
  - Panel: `bg-surface rounded-2xl shadow-card p-6`.
  - Heading: `text-xs font-semibold text-accent`, text "Same slip again".
  - Each item:
    1. `<label> · <ordinal> essay`;
    2. "This time:" with the original;
    3. "Last time:" with `original → correction`;
    4. the rule in a native `<details>` with summary "Rule", only when `rule` is not null;
    5. `PracticeFromPatternButton`.
  - One `PatternPracticeLockedNote` under the list.
  - Semantic tokens only. Add a small `ordinal(n)` helper in the same file (3rd, 4th, …, 11th,
    12th, 13th, 21st).

- [ ] **Step 2: Wire it into `page.tsx`.**
  - Only in the branch where `feedback !== null`, call `getRepeatedMistakes(submission.id)`.
  - Render the card in a `max-w-[1200px] mx-auto` wrapper between the header block and the
    three-column grid.
  - Pending and failed feedback render exactly as today.

- [ ] **Step 3: Run the checks**

  Run: `npm run typecheck && npx eslint . --ignore-pattern 'scripts/.tcf-cache/**' && npm test`
  Expected: all pass.

- [ ] **Step 4: Browser check.**
  - The dev server is usually already running on :3000 (CLAUDE.md); check before starting one.
  - Open the feedback page of an existing essay with no repeats, for example a sample essay. The
    page must look exactly as before, with no card and no console errors.
  - The card itself needs a member account with three essays that share a mistake. Do this only
    as the user decided at plan review. Writing test essays stores them in the production
    database.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(main)/practice/[submissionId]/feedback/_components/repeated-mistakes-card.tsx" "src/app/(main)/practice/[submissionId]/feedback/page.tsx"
git commit -m "feat(feedback): show repeated mistakes at the top of the feedback page"
```
