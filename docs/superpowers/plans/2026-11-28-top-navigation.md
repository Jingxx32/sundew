# Top Navigation and TCF-first IA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the left sidebar with a top navigation (`Listening Reading Writing Speaking` · `Tools ▾` `Me ▾`), give each TCF skill its own page, gather review into one tabbed page, and open TCF set 1 (with sample notebook cards) to guests.

**Architecture:** A single server-side helper (`requireTcfPractice`) replaces `requireFeature("tcf")` wherever guests may now act, and returns a `sampleOnly` flag that every query turns into a `tcf_sets.test_number = 1` filter. Members-only AI paths (tutor, card drafting, AI review generation) keep `requireFeature("tcf")`. The UI is rebuilt on top of the existing actions; new data functions are thin per-skill variants of existing ones.

**Tech Stack:** Next.js App Router (this repo's version — read `node_modules/next/dist/docs/` before routing/redirect code), TypeScript, Drizzle + postgres.js, Tailwind tokens, `node:test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-28-top-navigation-design.md`

## Global Constraints

- All UI text in English; no Chinese anywhere; French only in exam content and official section names used as subtitles ("Compréhension orale", "Compréhension écrite").
- No placeholder / "coming soon" cards.
- No anonymous paid-AI calls: guests never reach `getChatAI` / `getOpenAI`.
- Frozen code stays untouched: `src/lib/review/service.ts`, `src/lib/practice/service.ts`, `review_*` / `practice_*` tables; `REVIEW_DATA_ENABLED` / `REVIEW_CENTER_ENABLED` stay unset.
- Guest set: `tcf_sets.test_number = 1`, per skill. Switch: env `GUEST_TCF_SAMPLE_ENABLED`; unlock is **on** unless it is `"false"`.
- The "Today" recommendation logic (`recommendActivity`, `getTodayPlan().activity/alternatives`) is not changed.
- UI conventions from CLAUDE.md: semantic tokens only, `font-display` on page titles, pill actions, rectangular content, primitives from `src/components/ui/`.
- Commits: plain conventional-commit messages, **no `Co-Authored-By` or "Generated with" trailers** (CLAUDE.md).
- Verification per task: `npm run typecheck && npm run lint && npm test`. UI tasks also: exercise the page in the browser as admin and as guest at 1280px and 375px.
- Branch: start `feat/top-navigation` from `feat/tcf-tutor-notebook` (the notebook code this plan builds on lives there). Ask the user before pushing.

## Review Focus

1. A guest deep-links outside set 1 (`/tcf/exam?skill=listening&test=2`, `/tcf/drill?q=<set-2 id>`, `/api/media-url?path=<set-2 audio>`, `recordTcfQuestionAttempt` with a set-2 id) — must be refused server-side, not just hidden. → Task 2 tests + Task 2 Step 6 manual checks.
2. `GUEST_TCF_SAMPLE_ENABLED=false` — guests see `FeaturePreview` on TCF pages, the landing TCF card says "Invite only", and new guests get no sample notes. → Task 1 tests, Task 4 test, Task 10 test.
3. A notebook card whose source question was deleted by a reimport (`source_question_id` null, `source_locator` kept) — still listed, under the skill its locator names, without a link; a card with neither goes to "Unsorted". → Task 3 tests.
4. Old URLs (`/tcf`, `/tcf?skill=reading`, `/training`) and bookmarks land on the new pages. → Task 11 Step 2 checks.
5. A brand-new member with no history: no "Resume" row, review card reads "Nothing due", level cards say "Not started". → Task 6 Step 5 checks.

---

### Task 1: Guest TCF scope helper

**Files:**
- Create: `src/lib/access/tcf-scope.ts`, `src/lib/access/tcf-scope.test.ts`
- Modify: `src/lib/access/features.ts` (reword `tcf.memberReason`), `.env.example`, `CLAUDE.md` (env list)

**Interfaces:**
- Produces:
  - `GUEST_TCF_TEST_NUMBER = 1`
  - `guestTcfSampleEnabled(env?: { GUEST_TCF_SAMPLE_ENABLED?: string }): boolean`
  - `type TcfAccess = "full" | "sample" | "none"`
  - `tcfAccessFor(access: Access, sampleEnabled: boolean): TcfAccess`
  - `isTestNumberInScope(scope: TcfAccess, testNumber: number): boolean`
  - `type TcfScope = { user: AuthenticatedUser; sampleOnly: boolean }`
  - `requireTcfPractice(): Promise<TcfScope>` — throws `AuthenticationError("FEATURE_LOCKED")` when access is `"none"`
  - `tcfPracticePageGate(): Promise<{ locked: React.ReactElement | null; sampleOnly: boolean }>` — returns `<FeaturePreview feature="tcf" />` when `"none"` (lives in `src/lib/access/tcf-page-gate.tsx` because it renders JSX; same pattern as `page-gate.tsx`)
  - `sampleSetCondition(sampleOnly: boolean): SQL | undefined` — `eq(tcfSets.testNumber, GUEST_TCF_TEST_NUMBER)` or `undefined`

- [ ] **Step 1: Write the failing tests** in `tcf-scope.test.ts`:

```ts
test("members always get full TCF access", () => {
  assert.equal(tcfAccessFor("full", false), "full");
  assert.equal(tcfAccessFor("admin", true), "full");
});
test("guests get set 1 only while the switch is on", () => {
  assert.equal(tcfAccessFor("guest", true), "sample");
  assert.equal(tcfAccessFor("guest", false), "none");
});
test("the switch is on unless explicitly false", () => {
  assert.equal(guestTcfSampleEnabled({}), true);
  assert.equal(guestTcfSampleEnabled({ GUEST_TCF_SAMPLE_ENABLED: "false" }), false);
  assert.equal(guestTcfSampleEnabled({ GUEST_TCF_SAMPLE_ENABLED: "true" }), true);
});
test("sample scope admits test 1 only", () => {
  assert.equal(isTestNumberInScope("sample", 1), true);
  assert.equal(isTestNumberInScope("sample", 2), false);
  assert.equal(isTestNumberInScope("full", 37), true);
  assert.equal(isTestNumberInScope("none", 1), false);
});
```

- [ ] **Step 2: Run** `npx tsx --test src/lib/access/tcf-scope.test.ts` — expected FAIL (module not found).
- [ ] **Step 3: Implement** `tcf-scope.ts` (pure functions + `requireTcfPractice` using `requireUser` from `@/lib/auth/session`; env pattern copied from `src/lib/auth/guest.ts`) and `tcf-page-gate.tsx`. Reword `FEATURES.tcf.memberReason` to `"The full question bank is available to members; guests can try test 1."`. Add `GUEST_TCF_SAMPLE_ENABLED` to `.env.example` and to CLAUDE.md's env block: `GUEST_TCF_SAMPLE_ENABLED # "false" closes TCF test 1 to guests (on by default)`.
- [ ] **Step 4: Run** `npx tsx --test src/lib/access/tcf-scope.test.ts` — expected PASS.
- [ ] **Step 5: Commit** `feat(access): guest TCF scope limited to test 1`

---

### Task 2: Enforce the scope in TCF actions, pages and media

**Files:**
- Modify: `src/lib/actions/tcf.ts`, `src/lib/actions/vocab-gaps.ts` (`markTcfVocabGap`), `src/app/api/media-url/route.ts`, `src/app/tcf/drill/page.tsx`, `src/app/tcf/exam/page.tsx`, `src/app/tcf/review/page.tsx`, `src/lib/access/guard-coverage.test.ts`
- Test: `src/lib/access/guard-coverage.test.ts`

**Interfaces:**
- Consumes: Task 1 (`requireTcfPractice`, `sampleSetCondition`, `isTestNumberInScope`, `tcfPracticePageGate`).
- Produces: `listTcfSets(skill)` rows gain `locked: boolean` (true for a sample-only caller when `testNumber !== 1`). All other signatures unchanged.

Rules for `src/lib/actions/tcf.ts`: every export switches from `requireFeature("tcf")` to `const { user, sampleOnly } = await requireTcfPractice()` and adds `sampleSetCondition(sampleOnly)` to its `tcf_sets` join filter. Exports that take an id or test number and fall outside scope return the "not found" value they already return for a bad id (`[]` / `null`) — never an error that confirms the row exists. Writes (`recordTcfQuestionAttempt`, `recordTcfExamAttempt`, `deleteTcfQuestionAttempt`, `resetTcfQuestionLearningHistory`) throw `AuthenticationError("FEATURE_LOCKED")` for an out-of-scope question/test. Summary reads (`getTcfReviewCount`, `listRecentTcfAttempts`) keep returning 0 / `[]` when access is `"none"`. `markTcfVocabGap`: same treatment; confirm it makes no AI call (it calls no `getChatAI`; if it does, keep it members-only).

- [ ] **Step 1: Write the failing test** — in `guard-coverage.test.ts`, replace the `tcf.ts` entry of `WHOLE_FILES` with a dedicated test:

```ts
test("src/lib/actions/tcf.ts: every export goes through the TCF practice scope", () => {
  for (const [name, body] of exportedBodies("src/lib/actions/tcf.ts")) {
    assert.ok(body.includes("requireTcfPractice()"), `${name} must call requireTcfPractice()`);
    assert.ok(!body.includes('requireFeature("tcf")'), `${name} must not bypass the scope`);
  }
});
test("tcf pages gate through the practice scope", () => {
  for (const file of ["src/app/tcf/drill/page.tsx", "src/app/tcf/exam/page.tsx", "src/app/tcf/review/page.tsx"])
    assert.ok(readFileSync(file, "utf8").includes("tcfPracticePageGate()"), `${file} must call tcfPracticePageGate()`);
});
test("media-url scopes shared exam assets", () => {
  assert.ok(readFileSync("src/app/api/media-url/route.ts", "utf8").includes("sampleSetCondition("));
});
```

Move `markTcfVocabGap` from `SINGLE_EXPORTS` to a `requireTcfPractice()` assertion. Remove the three TCF page entries from `GATED_FILES`; keep `src/app/tcf/page.tsx` out (deleted in Task 11).
- [ ] **Step 2: Run** `npm test` — expected FAIL on the new assertions.
- [ ] **Step 3: Implement** the rules above in `tcf.ts` and `vocab-gaps.ts`. In `media-url/route.ts`, replace the `canTcf` boolean with `tcfAccessFor(user.access, guestTcfSampleEnabled())`; when it is `"sample"`, join `tcf_sets` and add `sampleSetCondition(true)` to the shared-asset lookup. Pages call `tcfPracticePageGate()` instead of `pageGate("tcf")`; `exam/page.tsx` treats an out-of-scope test like a missing one.
- [ ] **Step 4: Run** `npm test` — expected PASS.
- [ ] **Step 5: Lock the tutor for guests in the UI.** Guests now reach the drill and exam runners, which mount `TutorDock` (`src/app/tcf/_components/tutor-dock.tsx`, used by `drill-runner.tsx:369`). Pages pass `sampleOnly` down; when true, `TutorDock` renders a collapsed bar with the lock icon and `"Ask the tutor — members only. Tutor answers call paid AI."` instead of the chat, and never calls `/api/tcf/tutor` or the card-draft actions. Explanations render as for members.
- [ ] **Step 6: Run** `npm run typecheck && npm run lint` — expected clean.
- [ ] **Step 7: Manual check as a guest** (dev server, fresh guest): exam test 1 opens and plays audio; `/tcf/exam?skill=listening&test=2` shows "not found"; a level drill only serves test-1 questions; `fetch('/api/media-url?path=<a test-2 audioPath>')` in the console returns 404. As admin: test 2 still opens. Network tab shows no `/api/tcf/tutor` request from the guest. Paste the results.
- [ ] **Step 8: Commit** `feat(tcf): guests practise test 1, enforced server-side`

---

### Task 3: Notebook — guest-readable cards, per-skill lists

**Files:**
- Create: `src/lib/tcf/notebook/skill.ts`, `src/lib/tcf/notebook/skill.test.ts`
- Modify: `src/lib/actions/tcf-notebook.ts`, `src/lib/tcf/notebook/queries.ts`, `src/lib/access/guard-coverage.test.ts`

**Interfaces:**
- Produces:
  - `type NotebookSkill = "listening" | "reading"`
  - `skillFromLocator(locator: string | null): NotebookSkill | null` — `CO-…` → listening, `CE-…` → reading, else null
  - `getDueNotebookCards(skill?: NotebookSkill): Promise<NotebookReviewCard[]>` (filter added)
  - `countDueNotesBySkill(userId: string, now: Date): Promise<Record<NotebookSkill | "unsorted", number>>` in `queries.ts`
  - `listNotebookCards(skill: NotebookSkill, status: "active" | "dismissed"): Promise<NotebookListItem[]>` where `NotebookListItem = { noteId; kind; front; back; box; dueAt: Date; sourceLocator: string | null; sourceQuestionId: string | null }`; cards whose locator gives no skill are included in **both** skills' lists, flagged `unsorted: true`.
- Guards: `getDueNotebookCards`, `gradeNotebookCard`, `dismissNote`, `reviveNote`, `getDueNotebookCount`, `listNotebookCards` → `requireTcfPractice()` (guests own their seeded cards). `getTutorThread`, `proposeTutorCard`, `addTutorCard`, `generateNotebookReview` stay `requireFeature("tcf")`.

- [ ] **Step 1: Write the failing test** `skill.test.ts`:

```ts
test("locators name their skill", () => {
  assert.equal(skillFromLocator("CO-T13-Q30"), "listening");
  assert.equal(skillFromLocator("CE-T1-Q5"), "reading");
  assert.equal(skillFromLocator(null), null);
  assert.equal(skillFromLocator("XX-T1-Q1"), null);
});
```

And in `guard-coverage.test.ts`, replace the `tcf-notebook.ts` `WHOLE_FILES` entry with: the four AI/tutor exports must call `requireFeature("tcf")`; every other export must call `requireTcfPractice()` (or `canUse` for `getDueNotebookCount`, as today).
- [ ] **Step 2: Run** `npm test` — expected FAIL.
- [ ] **Step 3: Implement.** Filter by skill in SQL with `source_locator LIKE 'CO-%'` / `'CE-%'` (the locator survives reimports; `source_question_id` may be null).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — expected PASS / clean.
- [ ] **Step 5: Commit** `feat(notebook): per-skill notebook reads open to guests`

---

### Task 4: Seed sample notebook cards for guests

**Deviation from the spec, flagged for the user:** the spec says cards are exported into `src/lib/sample-workspace/fixtures/`. Card fronts/backs quote exam sentences, and that folder is committed to the public repository (CLAUDE.md: exam content has leaked into git twice). Instead, guest creation **copies the sample author's own set-1 cards from the database** (`sample-author@example.com`, which already exists for the workspace fixture). Nothing exam-related enters git; re-authoring after set 1 changes needs no export step.

**Files:**
- Create: `src/lib/sample-workspace/notebook.ts`, `src/lib/sample-workspace/notebook.test.ts`
- Modify: `src/lib/sample-workspace/seed.ts`, `scripts/sample-workspace/check.mts`, `docs/operations/guest-access.md`

**Interfaces:**
- Produces:
  - `SAMPLE_AUTHOR_EMAIL = "sample-author@example.com"`
  - `planSampleNotes(authorNotes: AuthorNote[], questionIdByLocator: Map<string, string>, userId: string, now: Date, newId: () => string): NewTcfNote[]` — pure
  - `seedSampleNotebook(userId: string, now: Date, tx: Dbx): Promise<number>` — returns rows inserted
- `AuthorNote` = the author's active `tcf_notes` row fields: `kind, lemma, byEar, comprehensionTag, point, front, back, sourceLocator`.

- [ ] **Step 1: Write the failing test** `notebook.test.ts`:

```ts
test("copies only test-1 cards whose locator still resolves, fresh and due now", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const notes = [note({ sourceLocator: "CO-T1-Q5" }), note({ sourceLocator: "CO-T2-Q1" }), note({ sourceLocator: "CE-T1-Q9" }), note({ sourceLocator: null })];
  const planned = planSampleNotes(notes, new Map([["CO-T1-Q5", "q-5"]]), "guest-1", now, () => "id");
  assert.equal(planned.length, 1);
  assert.deepEqual(
    { userId: planned[0].userId, sourceQuestionId: planned[0].sourceQuestionId, box: planned[0].box, dueAt: planned[0].dueAt, status: planned[0].status },
    { userId: "guest-1", sourceQuestionId: "q-5", box: 1, dueAt: now, status: "active" },
  );
  assert.equal(planned[0].sourceMessageId, null);
  assert.equal(planned[0].vocabularyGapId, null);
});
```

- [ ] **Step 2: Run** `npx tsx --test src/lib/sample-workspace/notebook.test.ts` — expected FAIL.
- [ ] **Step 3: Implement** `planSampleNotes` (test-1 locators only, via `/-T1-Q\d+$/`) and `seedSampleNotebook` (look up the author by `SAMPLE_AUTHOR_EMAIL`, read their active notes, resolve locators to current set-1 question ids, insert). Call it at the end of `seedSampleWorkspace` only when `guestTcfSampleEnabled()`; a missing author account inserts 0 and logs once, never throws. `check.mts` prints the `tcf_notes` count with the other tables.
- [ ] **Step 4: Run** `npm test` — expected PASS.
- [ ] **Step 5: Real run:** `npm run sample:check` (rolled-back transaction) — paste the per-table counts; `tcf_notes` shows the number of the author's set-1 cards (0 until the author creates them).
- [ ] **Step 6: Document** in `guest-access.md`: how to author sample cards (sign in locally as the sample author, open test-1 questions, add cards through the tutor; aim for ~3 per skill, more than one kind) and that they must be re-authored when test 1 is replaced.
- [ ] **Step 7: Commit** `feat(guest): seed sample notebook cards from the sample author`

---

### Task 5: Navigation model and top header

**Files:**
- Modify: `src/lib/navigation.ts` (rewrite), `src/app/(main)/layout.tsx`
- Create: `src/components/site-header.tsx`, `src/components/site-header-menus.tsx` (client: dropdowns + mobile sheet), `src/lib/navigation.test.ts`
- Delete: `src/components/sidebar.tsx`

**Interfaces:**
- Produces in `navigation.ts`:
  - `SKILL_NAVIGATION: NavigationItem[]` — Listening `/listening`, Reading `/reading`, Writing `/practice`, Speaking `/speaking`
  - `TOOLS_NAVIGATION` — Vocabulary `/vocabulary`, Conjugation `/conjugation`, Quiz & cloze `/quiz`, Library `/library`
  - `ME_NAVIGATION` — Progress `/progress`, Settings `/settings`, Account `/account`; `ADMIN_NAVIGATION` — Invites `/admin/invites`
  - `activeSkill(pathname: string): "listening" | "reading" | "writing" | "speaking" | null`
- `SiteHeader({ account, access })` replaces `Sidebar` with the same props. Account line and Sign out live in the Me menu header. Mobile: row 1 logo + ☰, row 2 the four skill tabs; ☰ opens a `Dialog` (existing `src/components/ui/dialog`) with Tools and Me groups. Dropdowns follow existing `cva` + `cn` primitives; add `src/components/ui/dropdown.tsx` only if no menu primitive exists.

- [ ] **Step 1: Write the failing test** `navigation.test.ts`:

```ts
test("each skill tab owns its routes", () => {
  assert.equal(activeSkill("/listening"), "listening");
  assert.equal(activeSkill("/listening/notebook"), "listening");
  assert.equal(activeSkill("/reading"), "reading");
  assert.equal(activeSkill("/practice/abc/feedback"), "writing");
  assert.equal(activeSkill("/speaking/task-2"), "speaking");
});
test("shared pages light no skill tab", () => {
  for (const p of ["/today", "/review", "/vocabulary", "/progress", "/library"]) assert.equal(activeSkill(p), null);
});
```

- [ ] **Step 2: Run** `npx tsx --test src/lib/navigation.test.ts` — FAIL.
- [ ] **Step 3: Implement** navigation, header and menus; swap `Sidebar` for `SiteHeader` in `(main)/layout.tsx`; change the layout from a row (`flex`) to a column; drop `pb-20 md:pb-0`. Guest bar and impersonation banner render under the header. Logo links to `/today`.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint`.
- [ ] **Step 5: Browser check** at 1280px and 375px as admin and guest: four tabs, menus open/close with keyboard (Esc, Tab), Invites only for admin, Sign out works, no horizontal scroll at 375px. Screenshot both widths.
- [ ] **Step 6: Commit** `feat(shell): top navigation replaces the sidebar`

---

### Task 6: Listening and Reading pages

**Files:**
- Create: `src/app/(main)/listening/page.tsx`, `src/app/(main)/reading/page.tsx`, `src/app/(main)/_components/tcf-skill-page.tsx`
- Modify: `src/lib/actions/tcf.ts` (`getLastTcfPractice`), `src/app/tcf/_components/tcf-header.tsx`, `src/app/tcf/layout.tsx`

**Interfaces:**
- Consumes: Task 2 (`listTcfSets` with `locked`), Task 3 (`countDueNotesBySkill`), existing `getTcfLevelSummaries`, `getTcfProgressOverview`, `getTcfReviewCount`.
- Produces:
  - `getLastTcfPractice(skill: "listening" | "reading"): Promise<{ level: TcfLevel } | null>` (skill now required; update its one caller)
  - `TcfSkillPage({ skill })` — async server component

Page order (spec): title + subtitle (`Compréhension orale` / `Compréhension écrite`) → Resume row (only when `getLastTcfPractice(skill)` is non-null) → Review card (`Review · {retry + notes} due · {retry} questions to retry · {notes} notebook cards`, `Start review →` → `/review?skill={skill}`; when both are 0: "Nothing due") → Practice by level (existing level cards; guest copy `"{n} of {total} sample questions"`) → Mock exams (locked numbers show a lock and "Members only", not links) → Notebook row (`{n} cards from {skill}`, `Browse →` → `/{skill}/notebook`). Strings: "Resume", "Review", "Practice by level", "Mock exams", "Not started", "{n} to retry", "Test {n} not found." The Tâche 2 link is not on this page.
`tcf-header.tsx` / `tcf/layout.tsx`: English strings ("Skip to the exercise"), back link goes to `/listening` or `/reading` per the current `skill` param, not `/today`; the skill switcher links to the new pages.
English-only also covers the remaining French UI strings under `src/app/tcf/**` (about 13: drill/exam/review runners, e.g. "Test {n} introuvable.", "Choisissez un autre test…"). Find them with `grep -rnE "é|è|à|ç" src/app/tcf --include=*.tsx` and translate only interface text — never question content, option text or "Compréhension orale/écrite".

- [ ] **Step 1: Implement** the action change, `TcfSkillPage`, two route files (each calls `tcfPracticePageGate()` first — add both files to `guard-coverage.test.ts` with that call), the header changes and the string translation.
- [ ] **Step 2: Run** `npm test` — the guard test from Step 1 passes.
- [ ] **Step 3: Run** `npm run typecheck && npm run lint`.
- [ ] **Step 4: Browser check** as admin on `/listening` and `/reading`: counts match the old `/tcf?skill=…` page; Resume opens the right drill; mock exam opens.
- [ ] **Step 5: Browser check** (Review Focus 5) with a fresh member account or a guest with no attempts: no Resume row, "Nothing due", "Not started". As guest: only mock 1 is a link.
- [ ] **Step 6: Commit** `feat(tcf): listening and reading skill pages`

---

### Task 7: Notebook browse page

**Files:**
- Create: `src/app/(main)/listening/notebook/page.tsx`, `src/app/(main)/reading/notebook/page.tsx`, `src/app/(main)/_components/notebook-list.tsx`

**Interfaces:**
- Consumes: Task 3 `listNotebookCards`, existing `dismissNote` / `reviveNote`.

List: kind chip, front, back (collapsed until clicked), box, due date, source link (`/tcf/drill?q={sourceQuestionId}`; plain locator text when the id is null), Dismiss / Restore. Filter `Active | Dismissed` via `?status=`. Unsorted cards under an "Unsorted" heading at the end. Empty state: "No notebook cards yet. Add one from the tutor while you practise." (guest: "Members add cards from the tutor; these are sample cards.").

- [ ] **Step 1: Implement**; add both routes to `guard-coverage.test.ts` with `tcfPracticePageGate()`.
- [ ] **Step 2: Run** `npm test && npm run typecheck && npm run lint`.
- [ ] **Step 3: Browser check** (Review Focus 3): as admin, Dismiss a card → it moves to Dismissed; Restore → back. For the null-source case, look for an existing card with `source_question_id` null (read-only query); if none exists, show the reviewer the branch in `notebook-list.tsx` that renders locator text without a link. `DATABASE_URL` is production — never edit rows to create the case.
- [ ] **Step 4: Commit** `feat(notebook): browse page per skill`

---

### Task 8: Review page with skill tabs

**Files:**
- Modify: `src/app/(main)/review/page.tsx` (rewrite), `src/app/(main)/review/session/page.tsx`, `src/app/(main)/review/session/_components/review-session.tsx`

**Interfaces:**
- Consumes: Task 3 `getDueNotebookCards(skill)`, `countDueNotesBySkill`; existing `getTcfReviewCount(skill)`, `getDueGapCards`, `/tcf/review?skill=`, `/vocabulary/review`.
- `/review/session?skill=listening|reading` → notebook cards of that skill only, `words=[]`; no `skill` keeps today's behaviour.
- `ReviewSession` gains `generateItems: boolean` (false for guests → skip the `/api/tcf/notebook-review` fetch and go straight to self-grading) and `backHref: string` (replaces the hard-coded `/today`; pass `/review?skill=…`).

Page: tabs `Listening · n | Reading · n | Vocabulary · n` (`?skill=listening|reading|vocabulary`, default = first tab with items, else Listening). Skill tab: "Notebook cards · {n} due · Start →" (`/review/session?skill=`) and "Questions to retry · {n} · Start →" (`/tcf/review?skill=`). Vocabulary tab: "{n} words due · Start →" (`/vocabulary/review`) + "Browse vocabulary". The old "Review items" list and the "Writing errors" row are removed (delete `getReviewItems` in `src/lib/actions/review.ts` only if nothing else imports it).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Run** `npm test && npm run typecheck && npm run lint`.
- [ ] **Step 3: Browser check** as guest: Listening tab shows the seeded cards; Start → self-grading without any `/api/tcf/notebook-review` request (Network tab); grading updates the count. As admin: notebook review still gets AI items.
- [ ] **Step 4: Commit** `feat(review): one review page with skill tabs`

---

### Task 9: Writing and Speaking pages

**Files:**
- Modify: `src/app/(main)/practice/page.tsx`, `src/app/(main)/speaking/page.tsx`
- Create: `src/app/(main)/practice/_components/focus-areas.tsx` (moved from the Today page markup)

Writing (`/practice`, title "Writing"): existing write-your-own and sample feedback → recent feedback history (existing submissions list if present, else omit) → Recent focus areas (component moved from `today/page.tsx`, data from a new exported `getRecentFocusAreas(): Promise<TodayFocusArea[]>` extracted from `getTodayPlan` in `today.ts` — same query, same links to `/progress?category=…`) → "Writing error archive →" `/progress`. Speaking: unchanged gating (`pageGate("speaking")`), title "Speaking", Task 2 card and pronunciation lab as today; no new content.

- [ ] **Step 1: Implement**; keep `getTodayPlan().focusAreas` intact (Task 10 stops rendering it).
- [ ] **Step 2: Run** `npm test && npm run typecheck && npm run lint`.
- [ ] **Step 3: Browser check** both pages as admin and guest.
- [ ] **Step 4: Commit** `feat(writing): writing page hosts focus areas`

---

### Task 10: Dashboard and guest entry points

**Files:**
- Modify: `src/app/(main)/today/page.tsx`, `src/lib/actions/today.ts`, `src/app/(main)/today/_components/guest-start-here.tsx`, `src/app/_components/landing/content.ts`, `src/app/_components/landing/content.test.ts`, the landing page component that renders `FEATURE_CARDS`

**Interfaces:**
- `TodayPlan.week` becomes `{ from: Date; tcfAnswers: number; notebookCardsAdded: number; daysPractised: number }` (drop `writingSubmissions`, `conjugationAnswers` from the type and the query only if nothing else reads them).
- New `TodayPlan.review: { listening: number; reading: number; vocabulary: number }` — listening/reading = retry + notebook due for that skill; vocabulary = the existing `dueVocabulary` count.
- New `TodayPlan.skillSummary: { listening: { answered: number; total: number; accuracy: number | null }; reading: same; writingPieces: number; speakingSessions: number }`.
- `landingFeatureCards(tcfSampleEnabled: boolean): FeatureCard[]` in `content.ts` — the `tcf` card's `inGuestTour` follows the flag.

Dashboard order: greeting + countdown (`goal.daysLeft` / `goal.examDate`: "{n} days to the TCF · {Mon d}", "TCF today", or "Set your exam date →" `/settings`) → the existing recommendation card, unchanged → Review card (hidden when all three are 0? no: shows "Nothing due") → four-skill summary row linking to each tab → This week. Removed: four-skill card grid, Recent focus areas. Guest "Start here": first step "Try a TCF listening test → /tcf/exam?skill=listening&test=1"; then the existing writing-feedback step; drop the "TCF, speaking and quiz are previews…" sentence; when the switch is off keep today's card.

- [ ] **Step 1: Write the failing test** in `content.test.ts`:

```ts
test("the TCF card joins the guest tour only while test 1 is open", () => {
  const on = landingFeatureCards(true).find((c) => c.key === "tcf")!;
  const off = landingFeatureCards(false).find((c) => c.key === "tcf")!;
  assert.equal(featureTag(on, true), "In the guest tour");
  assert.equal(featureTag(off, true), "Invite only");
});
```

Update "guest-visible cards come first" to run on `landingFeatureCards(true)` and `landingFeatureCards(false)`.
- [ ] **Step 2: Run** `npm test` — FAIL.
- [ ] **Step 3: Implement** the action fields, dashboard, guest card and landing cards.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run lint` — PASS.
- [ ] **Step 5: Browser check** as admin (countdown, review split, recommendation card identical to before) and as guest (Start here → test 1 exam opens). Set `GUEST_TCF_SAMPLE_ENABLED=false`, restart: landing says "Invite only", guest TCF pages show the preview.
- [ ] **Step 6: Commit** `feat(today): dashboard around the exam countdown and review`

---

### Task 11: Redirects, retired pages, docs, final verification

**Files:**
- Modify: `next.config.ts` (`redirects()`), `CLAUDE.md` (UI conventions / architecture mention of the sidebar, routes), `docs/roadmap.md` (one line: project 1 shipped)
- Delete: `src/app/(main)/training/page.tsx`, `src/app/tcf/page.tsx` (and its entry in `guard-coverage.test.ts`)

Redirects (permanent): `/training` → `/today`; `/tcf` with `has: [{ type: "query", key: "skill", value: "reading" }]` → `/reading`; `/tcf` → `/listening`. Read `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/redirects.md` first (order matters: the `has` rule before the bare one; query strings pass through).

- [ ] **Step 1: Implement** redirects and deletions; grep for remaining links to `/training`, `"/tcf?skill`, `href="/tcf"` and repoint them.
- [ ] **Step 2: Check redirects** (Review Focus 4): `curl -sI localhost:3000/tcf?skill=reading | grep -i location` → `/reading…`; same for `/tcf` → `/listening`, `/training` → `/today`. Paste output.
- [ ] **Step 3: Run** `npm run typecheck && npm run lint && npm test && npm run build` — all clean.
- [ ] **Step 4: Full walkthrough** as admin and guest at 1280px and 375px: dashboard → Listening → drill → explanation → mark a gap → Review tab → session → back. Screenshot each page; report counts of pages checked / issues found.
- [ ] **Step 5: Inspect the staged diff** for exam content before committing (`git diff --cached | grep -iE "transcript|passage"` should show code only).
- [ ] **Step 6: Commit** `chore(nav): redirect retired routes and update docs`
