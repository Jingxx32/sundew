# Guests Use Writing and Speaking Without AI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open writing and speaking to guests while every AI / paid-speech call stays members-only behind one `ai` switch, with a clear, consistent note on every disabled AI control.

**Architecture:** Add an `ai` key to the `FEATURES` registry (guest: false) and flip `writing` / `speaking` to guest: true. Every AI action and route calls `requireFeature("ai")` before writing anything; `assertAiAllowed` reads the same key. Guests save writing without feedback (`feedbackStatus: "members_only"`), get sample speaking scripts copied from the sample author at guest creation, and record/play back in the browser with no upload.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching routing/actions), Drizzle + postgres.js, Better Auth, `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-14-guest-no-ai-design.md`

## Global Constraints

- A guest request must never reach Nebius, OpenAI or Azure. A guest action must not leave a submission in `pending` or `failed`.
- TCF, quiz/cloze, upload, notebook, tutor, look-up rules: unchanged.
- UI copy is English. AI actions keep the `Sparkles` icon; every AI lock uses `<MembersOnlyNote feature="ai" />` (existing `LockKeyhole` look). No new colours, badges or lock styles. Semantic tokens only.
- `FEATURES.ai.memberReason` is exactly: `AI runs on paid services; everything else is open to guests.`
- `FEATURES.ai.label` is exactly: `AI features`.
- New `feedbackStatus` value is exactly `"members_only"` (text column; no migration).
- Scripts: `SCRIPT_MAX_CHARS = 5000`; empty scripts rejected.
- Work on branch `feat/guest-no-ai`. Commit messages are plain conventional commits **with no `Co-Authored-By` or "Generated with" trailer** (CLAUDE.md). Inspect `git diff --staged` before every commit; no exam content in the diff.
- Checks: `npm run typecheck && npm run lint && npm test`. Only the tests listed here; no UI/nav tests.

## Review Focus

1. A guest's own saved (ungraded) essay becomes their newest submission → every "see sample feedback" link (Today tour, `FeaturePreview`, the members-only feedback card) must still open a **graded** submission. Covered by `gradedOnly` in Task 3 and checked in Task 6 step 2.
2. A `members_only` submission must never show the retry card ("The AI feedback didn't come through") or the polling spinner. Task 3 step 5; checked in Task 6 step 2.
3. A member's flow is unchanged: AI feedback still runs, scoring still runs, Regenerate still works. Task 6 step 4 runs one member submission and one scored sentence.
4. Guest recording when the mic is denied or the browser lacks `MediaRecorder`: the existing `micError` line shows; nothing is uploaded. Object URLs are revoked on re-record and unmount. Task 5 step 3; checked in Task 6 step 3.
5. Guests created before deploy have no sample scripts: every prompt still offers "Write my own script", so speaking is usable. Task 5 step 2; checked in Task 6 step 3 with a prompt that has no sample script.

---

### Task 1: The `ai` switch

**Files:**
- Modify: `src/lib/access/features.ts`, `src/lib/access/ai-guard.ts`, `src/lib/access/access.test.ts`
- Modify: `src/components/feature-preview.tsx`

**Interfaces:**
- Produces: `FeatureKey` includes `"ai"`; `canUse(access, "ai")` is `false` for guests, `true` otherwise. `FeaturePreview feature="ai"` renders an AI-features preview.

- [ ] **Step 1: Create the branch** — `git switch -c feat/guest-no-ai`.
- [ ] **Step 2: Update the registry test** in `access.test.ts` ("full and admin use everything; guests follow the registry"): expected guest map becomes
  `{ tcf: false, speaking: true, quiz: false, writing: true, microDrill: false, upload: false, lookup: "sample", enrich: false, notebook: false, ai: false }`.
- [ ] **Step 3: Run** `npx tsx --test src/lib/access/access.test.ts` — expect FAIL (speaking/writing still false, `ai` missing).
- [ ] **Step 4: Implement.** In `FEATURES`: `writing.guest = true`, `speaking.guest = true`; add `ai: { guest: false, label: "AI features", memberReason: "AI runs on paid services; everything else is open to guests." }`. In `assertAiAllowed`, replace `user?.access === "guest"` with `user && canUse(user.access, "ai") !== true` (same behaviour today; the quota hook later).
- [ ] **Step 5: `FeaturePreview`.** `DESCRIPTIONS` gains `ai: "Structured writing feedback, pronunciation scoring and the Task 2 simulation run on paid AI and speech services."`. Move the current `case "speaking"` showcase to `case "ai"` with `does`: `["Writing feedback that classifies every error", "Pronunciation scoring by Azure Speech", ...(task2 ? ["A timed TCF Task 2 simulation"] : [])]` and the same "See AI writing feedback" link; drop the speaking case and the speaking-specific description branch. The sample lookup becomes `feature === "ai" ? await listRecentSubmissions(1, { gradedOnly: true })` (Task 3 adds the option; until then pass `1` only and fix in Task 3).
- [ ] **Step 6: Run** `npx tsx --test src/lib/access/access.test.ts && npm run typecheck` — expect PASS.
- [ ] **Step 7: Commit** (include the spec): `git add docs/superpowers/specs/2026-12-14-guest-no-ai-design.md src/lib/access src/components/feature-preview.tsx` → `feat(access): add an ai switch and open writing and speaking to guests`.

### Task 2: Gate every AI action and route on `ai`

**Files:**
- Modify: `src/lib/actions/tasks.ts`, `src/lib/actions/speaking.ts`, `src/lib/actions/speaking-simulation.ts`
- Modify: `src/app/api/speaking/assess/route.ts`, `src/app/api/speaking/follow-ups/[followUpId]/route.ts`, `src/app/api/speaking/sessions/[sessionId]/turns/route.ts`, `src/app/api/speaking/recordings/[assetId]/route.ts`
- Modify: `src/app/(main)/speaking/task-2/page.tsx`, `src/app/(main)/speaking/sessions/[sessionId]/page.tsx`, `src/app/(main)/speaking/sessions/[sessionId]/feedback/page.tsx`
- Test: `src/lib/access/guard-coverage.test.ts`

**Interfaces:**
- Consumes: `FeatureKey "ai"` (Task 1).
- Produces: AI exports refuse guests with `FEATURE_LOCKED` before any write.

- [ ] **Step 1: Write the failing coverage tests** in `guard-coverage.test.ts`:
  - `WHOLE_FILES`: drop the `speaking.ts` entry; `speaking-simulation.ts` feature becomes `"ai"`.
  - New test `speaking.ts: AI exports need ai, the rest need speaking`: for `["generateScript", "startScriptSession", "finishScriptSession"]` assert body includes `requireFeature("ai")`; every other export includes `requireFeature("speaking")`.
  - New test `tasks.ts: AI exports need ai`: `["generateWritingTask", "practiceFromPattern", "quickWrite", "regenerateFeedback"]` include `requireFeature("ai")`.
  - New test `speaking routes need ai`: each of the four route files' source includes `requireFeature("ai")`.
- [ ] **Step 2: Run** `npx tsx --test src/lib/access/guard-coverage.test.ts` — expect FAIL on the new assertions.
- [ ] **Step 3: Implement.** Replace `requireFeature("writing")` with `requireFeature("ai")` in the four writing AI exports; `requireFeature("speaking")` → `requireFeature("ai")` in `generateScript`, `startScriptSession`, `finishScriptSession`, every `speaking-simulation.ts` export, and the four routes. The three simulation pages use `pageGate("ai")`. Leave `writeFromTcfPassage` on `requireFeature("tcf")` (already guest-refused). `createSubmission` changes in Task 3.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — expect PASS.
- [ ] **Step 5: Commit** — `feat(access): gate AI writing and speaking actions on the ai switch`.

### Task 3: Guest writing — save without feedback

**Files:**
- Modify: `src/lib/actions/tasks.ts` (`createSubmission`, `listRecentSubmissions`, new `listWritingTasks`)
- Modify: `src/app/(main)/practice/_components/writing-form.tsx`, `src/app/(main)/practice/page.tsx`
- Create: `src/app/(main)/practice/[submissionId]/feedback/_components/members-only-feedback.tsx`
- Modify: `src/app/(main)/practice/[submissionId]/feedback/page.tsx`
- Modify (lock key `"writing"` → `"ai"`): `practice/_components/quick-write-button.tsx`, `practice/[submissionId]/feedback/_components/feedback-retry.tsx`, `documents/[id]/_components/reader-client.tsx`, `progress/_components/top-patterns-action.tsx`
- Modify: `src/app/(main)/today/_components/guest-start-here.tsx`, `src/components/feature-preview.tsx`

**Interfaces:**
- Consumes: `canUse(access, "ai")` (Task 1).
- Produces:
  - `listRecentSubmissions(limit = 5, opts: { gradedOnly?: boolean } = {}): Promise<Array<{ id: string; promptEn: string; submittedAt: Date; feedbackStatus: string }>>` — `gradedOnly` filters to `feedbackJson IS NOT NULL`.
  - `listWritingTasks(limit = 4): Promise<Array<{ id: string; promptEn: string; minWordCount: number; maxWordCount: number }>>` — the caller's tasks, newest first, `requireUser()`.
  - `MembersOnlyFeedback({ sampleHref }: { sampleHref: string | null })`.

- [ ] **Step 1: `createSubmission`.** First add to the tasks coverage test: `createSubmission` body includes `canUse(user.access, "ai")`; run it, expect FAIL. Then keep `requireFeature("writing")`. `const withAi = canUse(user.access, "ai") === true;` call `assertAiBudget("generate")` only when `withAi`. Insert with `feedbackStatus: withAi ? "pending" : "members_only"`. When `!withAi`: revalidate as today and `redirect` before the `after()` block, so no AI work is scheduled.
- [ ] **Step 2: Queries.** Add `feedbackStatus` and the `gradedOnly` option to `listRecentSubmissions`; add `listWritingTasks`. Switch every "sample feedback" lookup to `{ gradedOnly: true }`: `guest-start-here.tsx`, `feature-preview.tsx`.
- [ ] **Step 3: Writing form.** Drop the `writing` lock; `const aiLocked = useFeatureLocked("ai")`. The textarea and submit button are always enabled. Button label: `aiLocked ? "Save my writing" : "Submit for Feedback"`; pending label `aiLocked ? "Saving…" : "Submitting…"`. When `aiLocked`, show `<MembersOnlyNote feature="ai" className="mr-auto" />` where the writing note was. The below-minimum hint mentions "richer feedback" only when not `aiLocked`.
- [ ] **Step 4: Writing home (`practice/page.tsx`).** For guests, add a `HomeCard` titled `Sample tasks` (subtitle: `Write on a task from the sample workspace. Your answer is saved; AI feedback is for members.`) listing `listWritingTasks()` as links to `/practice?taskId=<id>`, styled like the existing history list items, placed after the history card. In the history list, an item with `feedbackStatus === "members_only"` says `View writing` instead of `View feedback`.
- [ ] **Step 5: Feedback page.** Branch order when `feedback === null`: `"members_only"` → `<MembersOnlyFeedback sampleHref={...} />` (sample from `listRecentSubmissions(1, { gradedOnly: true })`); `"pending"` → `FeedbackPending`; else → `FeedbackRetry`. `MembersOnlyFeedback` is a `max-w-[1200px] mx-auto` card in the `FeaturePreview` style: accent icon tile with `Sparkles`, heading `AI feedback is for members`, line `Your writing is saved. Members get every error classified into their learner profile.`, a `See sample feedback` link (when `sampleHref`), a `Write another` link to `/practice`, and `<MembersOnlyNote feature="ai" />`. The saved text keeps rendering via `SubmissionText` as today.
- [ ] **Step 6: Lock keys.** In the four files listed, `useFeatureLocked("writing")` → `useFeatureLocked("ai")` and `MembersOnlyNote feature="writing"` → `feature="ai"`. `GuestStartHere` footer copy: `Quiz is a preview, and AI features stay with members.`
- [ ] **Step 7: Run** `npm test && npm run typecheck && npm run lint` — expect PASS.
- [ ] **Step 8: Commit** — `feat(writing): let guests write and save without AI feedback`.

### Task 4: Sample speaking scripts for new guests

**Files:**
- Create: `src/lib/sample-workspace/speaking.ts`, `src/lib/sample-workspace/speaking.test.ts`
- Modify: `src/lib/sample-workspace/seed.ts`, `src/lib/sample-workspace/format.ts`, `scripts/sample-workspace/export.mts`

**Interfaces:**
- Produces:
  - `planSampleScripts(authorScripts: Array<{ promptId: string; content: string; createdAt: Date }>, userId: string, now: Date, newId: () => string): Array<typeof speakingScripts.$inferInsert>` — pure; keeps the newest script per `promptId`, drops empty content, sets `userId`, `createdAt: now`, `profileSnapshot: null`.
  - `seedSampleSpeakingScripts(userId: string, now: Date, tx: Dbx): Promise<number>` — reads the author (`SAMPLE_AUTHOR_EMAIL` from `./notebook`) scripts, inserts the plan; warns and returns 0 with no author or no scripts (mirror `seedSampleNotebook`).
  - `DB_COPIED_TABLES = new Set(["tcf_notes", "speaking_scripts"])` in `format.ts`.

- [ ] **Step 1: Write the failing test** `speaking.test.ts`, test `planSampleScripts keeps the newest script per prompt for the guest`: two author scripts for prompt `p1` (older `"old"`, newer `"new"`), one for `p2` with content `"  "`, one for `p3` → result has 2 rows, `p1` content `"new"`, `p3` present, every row `userId === "guest"` and `createdAt === now`, ids from `newId`.
- [ ] **Step 2: Run** `npx tsx --test src/lib/sample-workspace/speaking.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement** `speaking.ts`; in `seed.ts` add `counts.speaking_scripts = await seedSampleSpeakingScripts(userId, now, tx);` (always, not tied to the TCF flag).
- [ ] **Step 4: Export no longer aborts on DB-copied tables.** In `export.mts`, a table in `DB_COPIED_TABLES` is skipped (not exported, not added to `blocked`). Other `tcf_` / `speaking_` / `quiz_` rows still abort. The header comment says these two are copied from the database at guest creation.
- [ ] **Step 5: Run** `npm test && npm run typecheck` — expect PASS.
- [ ] **Step 6: Commit** — `feat(sample): copy the sample author's speaking scripts to new guests`.
- [ ] **Step 7 (needs the user's go-ahead): Author the sample scripts.** Ask the user before doing this — it writes to the database in `DATABASE_URL`. On localhost, sign in as `sample-author@example.com` (code prints in the dev console), open three prompts spread across tasks, click Generate script (Nebius; no cost confirmation needed). Then `npm run sample:check` and paste its counts; `speaking_scripts` must be 3.

### Task 5: Guest speaking — write your own script, record and play back

**Files:**
- Create: `src/lib/speaking/script-limit.ts`
- Modify: `src/lib/actions/speaking.ts` (new `createScript`; length cap on `updateScript`)
- Modify: `src/app/(main)/speaking/_components/script-workbench.tsx`, `src/app/(main)/speaking/_components/sentence-row.tsx`, `src/app/(main)/speaking/page.tsx`

**Interfaces:**
- Consumes: `FeatureKey "ai"`; gates from Task 2.
- Produces:
  - `SCRIPT_MAX_CHARS = 5000` in `script-limit.ts` (a `"use server"` file may only export async functions).
  - `createScript(promptId: string, content: string): Promise<SpeakingScript>` — `requireFeature("speaking")`; trims; throws `UserFacingError`-style errors (follow `src/lib/user-error.ts`) for empty or over `SCRIPT_MAX_CHARS`; 404-style error for an unknown prompt; inserts with `profileSnapshot: null`; revalidates the script page. `updateScript` applies the same length cap.
  - `SentenceRow` props become `{ index; sentence; mode: "score" | "playback"; active: boolean; sessionId: string | null; result; onResult }`.

- [ ] **Step 1: Add** `createScript` and the cap; add the `createScript` assertion to the speaking coverage test (export exists, calls `requireFeature("speaking")`). Run `npm test` — expect PASS.
- [ ] **Step 2: Script workbench.** `const aiLocked = useFeatureLocked("ai")`.
  - No script: show a `Write my own script` button (opens the existing textarea; Save calls `createScript`) for everyone. `Generate script` keeps its `Sparkles` button, disabled when `aiLocked`, with `<MembersOnlyNote feature="ai" />` under the buttons. Empty-state line for guests: `Write a short script in French, then record it line by line.`
  - With a script: `Regenerate` disabled when `aiLocked`.
  - Practice panel when `aiLocked`: `Start practice` sets a local `practicing` flag (no server call); no `Finish`, no scores, no `n/m scored` counter; rows get `mode="playback"`, `active={practicing}`. Above the list, one `<MembersOnlyNote feature="ai" />` and the line `Record each sentence and play it back. Scoring is an AI feature.` Members keep today's flow with `mode="score"`, `active={sessionId !== null}`.
- [ ] **Step 3: Sentence row playback mode.** On stop: no fetch; `URL.createObjectURL(blob)` into state and render a compact native `<audio controls>` under the sentence. Revoke the previous URL on re-record and all URLs on unmount. `micError` shows as today. Score mode unchanged.
- [ ] **Step 4: Speaking home.** For guests (`requirePageUser()` → `access`), under the Task 2 card's button add `<MembersOnlyNote feature="ai" className="mt-3" />`. The Task 2 page itself shows `FeaturePreview feature="ai"` via Task 2's gate.
- [ ] **Step 5: Run** `npm run typecheck && npm run lint && npm test` — expect PASS.
- [ ] **Step 6: Commit** — `feat(speaking): let guests write scripts and practise without scoring`.

### Task 6: Readiness copy, docs, and the real run

**Files:**
- Modify: `src/lib/actions/readiness.ts`, `docs/operations/guest-access.md`, `CLAUDE.md` ("Access levels")
- Scratch (not committed): `/private/tmp/claude-501/s/332534902736/scratchpad/guest_probe.py`

- [ ] **Step 1: Readiness.** Writing and speaking `membersOnly(...)` use `canUse(user.access, "ai") !== true`; the `no_data` detail for those two reads `Needs AI scoring — members only.` (TCF lines unchanged). Docs: describe the `ai` switch, guest writing (`members_only`), guest speaking (local playback, sample scripts copied from the author like notebook cards, `DB_COPIED_TABLES`), and that a guest quota will flip `ai`. Commit — `docs(access): document the ai switch and guest writing and speaking`.
- [ ] **Step 2: Real run — writing (guest).** Reuse the user's dev server on :3000 if running. In the browser pane, start a fresh guest; open a sample task from `Sample tasks`; write and save. Expect: redirect to the feedback page showing the members-only card, `See sample feedback` opens a graded essay, Today's tour link still opens a graded essay, dev-server log shows no AI request, and Progress, Today and the writing home render without errors with the saved essay present. Report: submissions created / AI calls (must be 0).
- [ ] **Step 3: Real run — speaking (guest).** Open a prompt with a sample script and one without; write a script on the second; record and play back two sentences on each. Network panel: no request to `/api/speaking/*`. Deny the mic once and confirm the error line. Report: prompts opened / recordings played / speaking requests (must be 0).
- [ ] **Step 4: Real run — member regression.** Signed in as the admin account the user uses locally (ask if unsure): one writing submission gets AI feedback; one scored sentence returns scores.
- [ ] **Step 5: Probe as a script, the way an outsider would.** `guest_probe.py` (run with `python3 -I`) creates its own guest through Better Auth's anonymous sign-in on `http://localhost:3000` (ask the user first: it creates a guest row in the `DATABASE_URL` database, deleted after 7 days), then with that cookie:
  - POST `/api/speaking/assess`, `/api/speaking/sessions/<any>/turns`, `/api/speaking/follow-ups/<any>` → 401/403 each;
  - POST `/api/tcf/tutor` → refused;
  - GET `/api/media-url?path=<a member-set audio path>` and `<a member-set image path>` → 404; a G-1 audio path → 200;
  - GET the drill and exam pages for a member test (`/tcf/exam?skill=listening&test=1`, `?skill=reading&test=1`) → response body contains none of three known member question stems;
  Print a table of request / status / pass. Paste it to the user.
- [ ] **Step 6: Final checks** — `npm run typecheck && npm run lint && npm test && npm run sample:check`; paste the summaries. Do not push; ask the user.
