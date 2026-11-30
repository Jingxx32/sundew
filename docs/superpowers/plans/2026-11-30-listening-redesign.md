# Listening / Reading Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Listening/Reading home as four large cards, and restyle the question-bank practice page and the mock-exam pages (new test list, timer) in the same large-type light style.

**Architecture:** Server components keep calling `src/lib/actions/tcf.ts`; this plan adds one count, a level reset and richer per-set exam stats there. One new client shell (sidebar + main column) is shared by the drill and exam runners. Exam progress stays in local storage, now also holding the timer.

**Tech Stack:** Next.js 16 App Router (read `node_modules/next/dist/docs/` before touching routing APIs), React, Tailwind v4 tokens from `globals.css`, Drizzle + postgres.js, `node:test` via `npm test`.

**Spec:** `docs/superpowers/specs/2026-11-30-listening-page-redesign-design.md`. Mockups in `.superpowers/brainstorm/52615-1796014495/content/` (gitignored): `listening-layout-v2.html` (home; Mistakes v1 without "Most missed"), `question-bank-v2.html`, `transcript-states.html`, `mock-exams-v2.html`.

## Global Constraints

- Light theme only. Geist for UI; Plus Jakarta Sans only via the existing `h1` base rule / `font-display`.
- Semantic tokens only (`bg-surface`, `text-muted-foreground`, `bg-danger-soft`, `bg-level-a1` …) — never raw hex.
- Type scale: page `h1` 56px (`text-[56px]` desktop, smaller on phones), card titles 24px/700, body 16px, headline numbers 56px (home) / 40px (sidebars), question prompt 22px, options 18px. **Nothing under 13px.**
- Cards: `bg-surface border-border rounded-[24px]`; inner tiles `rounded-[18px]`; actions are pills (`Button`).
- UI copy is English. Card titles exactly: `Question bank · Train by level`, `Smart review`, `Mock exams`, `Mistakes`.
- Server actions in gated areas start with `requireTcfPractice()`; errors for users are `UserFacingError`; client shows `userErrorMessage(err, fallback)`.
- Guests (`sampleOnly`) see only free sets; nothing here may widen that.
- No AI calls, no schema migrations.
- Tests: only the two named below. **No UI tests.** Checks per task: `npm run typecheck && npm run lint`.
- Commits: conventional messages, **no `Co-Authored-By` / "Generated with" trailers**.

## Review Focus

- A level with 0 questions for a guest (sample has none at C2, say) — card dimmed, no link, no Reset; drill page shows its empty state, not a crash.
- Reset on a level the user never answered — button hidden; if called anyway, deletes 0 rows and succeeds.
- Exam timer reaching 0 with unanswered questions — submits immediately without the "unanswered" confirm, scoring blanks as wrong.
- Reload mid-exam — answers *and* remaining time restore; an old save without `remainingSeconds` starts the full duration.
- A listening question with `transcript = null` — panel shows the grey "No transcript" state with no blur and no reveal button.

---

### Task 1: Data — mastered count, level reset, exam stats, transcript setting

**Files:**
- Modify: `src/lib/tcf/learning.ts` (add `isTcfMastered`)
- Test: `src/lib/tcf/learning.test.ts`
- Modify: `src/lib/actions/tcf.ts` (`TcfSetProgress`, `getTcfProgressOverview`, new `getTcfMasteredCount`, new `resetTcfLevelProgress`)
- Modify: `src/lib/actions/settings.ts` (transcript setting)

**Interfaces — Produces:**
- `isTcfMastered(summary: TcfQuestionLearningSummary): boolean`
- `getTcfMasteredCount(skill: "listening" | "reading"): Promise<number>`
- `resetTcfLevelProgress(skill: "listening" | "reading", level: TcfLevel): Promise<{ deleted: number }>`
- `TcfSetProgress` becomes `{ total: number; answered: number; lastExam: { score: number; total: number; answeredAt: Date } | null; bestExam: { score: number; total: number } | null; examRuns: number }`
- `getTranscriptAlwaysShow(): Promise<boolean>`, `setTranscriptAlwaysShow(on: boolean): Promise<void>` (user_settings key `tcf_transcript_always_show`, value `"true"`/`"false"`)

- [ ] **Step 1: Write the failing test** in `learning.test.ts`

```ts
test("mastered = stable after having been missed", () => {
  const base = { attemptCount: 4, correctCount: 3, uncertainCount: 0, lastAnsweredAt: new Date(), latestCorrect: true, latestUncertain: false, consecutiveConfidentCorrect: 3, nextReviewAt: null, status: "stable" as const, needsReview: false };
  assert.equal(isTcfMastered(base), true);
  assert.equal(isTcfMastered({ ...base, attemptCount: 3, correctCount: 3 }), false); // never missed
  assert.equal(isTcfMastered({ ...base, attemptCount: 3, correctCount: 3, uncertainCount: 1 }), true); // once guessed
  assert.equal(isTcfMastered({ ...base, status: "in_progress", consecutiveConfidentCorrect: 2 }), false);
});
```

- [ ] **Step 2:** `npm test` → FAIL (`isTcfMastered` not exported).
- [ ] **Step 3: Implement `isTcfMastered`**: `status === "stable" && (correctCount < attemptCount || uncertainCount > 0)`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: `getTcfMasteredCount`** — like `getTcfReviewCount`: sum over the six levels of `getTcfQuestionLearning(skill, level)` filtered by `isTcfMastered`; return 0 when TCF access is `"none"`.
- [ ] **Step 6: Exam stats** — in `getTcfProgressOverview`, initialise each set as `{ total: 0, answered: 0, lastExam: null, bestExam: null, examRuns: 0 }`; in the ascending exam loop set `lastExam` (with `answeredAt`), bump `examRuns`, and keep `bestExam` as the highest `score / total`. Fix every reader of `bySet[…].lastExam` (`grep -rn "lastExam" src`).
- [ ] **Step 7: `resetTcfLevelProgress`** in `tcf.ts`, modelled on `resetTcfQuestionLearningHistory`: `requireTcfPractice()`; validate `level` against `LEVEL_ORDER`; select ids of questions in (skill, level, `sampleSetCondition(sampleOnly)`); in one transaction delete the caller's `tcf_question_attempts` for those ids (all modes) — when `reviewDataEnabled()`, `lockReviewOwner` first and `syncReviewTarget` per id like the single-question reset; return `{ deleted }` (row count); call `revalidateTcfLearningPaths()`. Keeps `tcf_attempts`, notes, tutor messages, vocabulary.
- [ ] **Step 8: Transcript setting** in `settings.ts`, copying `getCefrLevel`/`setCefrLevel` (no `revalidatePath`).
- [ ] **Step 9:** `npm run typecheck && npm run lint && npm test` → clean.
- [ ] **Step 10: Commit** `feat(tcf): mastered count, level reset and richer exam stats`

---

### Task 2: Empty-state primitive and audio failure

**Files:**
- Create: `src/components/ui/empty-state.tsx`
- Modify: `src/app/tcf/_components/audio-player.tsx`

**Interfaces — Produces:**
- `EmptyState({ tone: "soon" | "none" | "error"; icon: ReactNode; title: string; children?: ReactNode /* one sentence */; action?: ReactNode; className?: string })` — `cva` + `cn` like `Button`/`Chip`: 52px tinted icon tile (`soon` = `bg-warning-soft text-warning`, `none` = `bg-surface-muted text-subtle-foreground`, `error` = `bg-danger-soft text-danger`), bold 17px title, 15px muted sentence, action right-aligned.

- [ ] **Step 1:** Build `EmptyState`. Icons from `lucide-react` (`Sparkles` soon, `Minus` none, `AlertCircle` error).
- [ ] **Step 2:** In `audio-player.tsx` track `failed` from the `<audio>` `onError`; when failed render `<EmptyState tone="error" title="Audio didn't load" action={Try again}>Check your connection and try again. You can still answer.</EmptyState>` in place of the player; Try again clears `failed` and calls `audioRef.current.load()`.
- [ ] **Step 3:** `npm run typecheck && npm run lint` → clean. Check in the browser by pointing one question's audio at a bad URL in devtools (do not commit that).
- [ ] **Step 4: Commit** `feat(ui): empty-state primitive and audio load failure state`

---

### Task 3: Listening / Reading home — four cards

**Files:**
- Modify: `src/app/(main)/_components/tcf-skill-page.tsx` (composition only)
- Create in `src/app/(main)/_components/`: `question-bank-card.tsx`, `level-reset-button.tsx` (client), `mock-exams-card.tsx`, `mistakes-card.tsx`, `smart-review-card.tsx`, `home-card.tsx` (shared card frame: title + optional round arrow link)

**Interfaces — Consumes:** Task 1 (`getTcfMasteredCount`, `resetTcfLevelProgress`, `TcfSetProgress`), existing `getTcfLevelSummaries`, `listTcfSets`, `getTcfReviewCount`, `getTcfProgressOverview`, `getLastTcfPractice`.

- [ ] **Step 1: `HomeCard({ title, href?, className?, children })`** — header row: 24px title, and a 44px round `bg-foreground text-surface` arrow (`ArrowUpRight`) link when `href` is set; `href === null` renders the muted ghost arrow (Smart review).
- [ ] **Step 2: Page frame** — `h1` (56px) skill label, subtitle `"{Compréhension orale|écrite} · {N} questions from A1 to C2"` (N = sum of level totals). Grid: row 1 `md:grid-cols-[2fr_1fr]` (bank, smart review), row 2 `md:grid-cols-2` (mock exams, mistakes); single column below `md`. Remove the Resume bar, Review card, "Practice by level" heading, test grid and Notebook card.
- [ ] **Step 3: `QuestionBankCard`** — no header arrow. Left panel `bg-gradient-to-br from-level-a1 to-level-b1` holding a white "Quick start" box: hint "Picks up where you left off, new questions first." and one primary pill: `Continue {level}` → `/tcf/drill?skill=…&level={last.level}` or `Start A1` (first level with questions) when `getLastTcfPractice` is null. Right: 3×2 level grid; cell = level code 28px/800, label, `answered / total` (16px), 6px bar, guest hint `"{n} sample · {m} for members"`; cell links to the drill; empty level dimmed, not a link.
- [ ] **Step 4: `LevelResetButton({ skill, level, answered })`** — client; renders nothing when `answered === 0`; small "Reset" text button placed **outside** the cell's `<Link>` (absolute in the cell corner, `stopPropagation` not relied on). Opens `Dialog`: title `Reset {level}?`, body `This deletes your answers to {answered} {level} questions. Mistakes and mastered counts for {level} go back to zero. Mock exam scores are kept. This can't be undone.`, buttons Cancel / `Reset {level}` (danger). On confirm `await resetTcfLevelProgress(skill, level)`, close, `router.refresh()`; show `userErrorMessage(err, "Reset failed. Try again.")` inline on failure.
- [ ] **Step 5: `SmartReviewCard`** — ghost arrow; dashed striped box with `Coming soon` chip (`bg-warning-soft text-warning`) and "AI turns the mistakes you keep making into review cards and new questions."
- [ ] **Step 6: `MockExamsCard`** — arrow → `/{skill}/exams`. Two `bg-surface-muted` tiles: "Tests completed" `X / N` (X = sets with `examRuns > 0`, N = visible sets) + sub-line `"{free} free · {member} member"`; "Last score" = latest `lastExam` across sets by `answeredAt`: `score / total` + `"Test {label} · {Mon D}"`, else `—` + "No full test finished yet".
- [ ] **Step 7: `MistakesCard`** — arrow → `/tcf/review?skill=…`. Left tile `bg-danger-soft`: "To fix" + 56px `text-danger` number (= `getTcfReviewCount(skill)`, questions only; due notebook cards still appear inside Review mode) and dark pill "Review mode" → `/review?skill=…`. Right tile same height: "Mastered" + 56px `text-success` number from `getTcfMasteredCount`.
- [ ] **Step 8:** `npm run typecheck && npm run lint` → clean; open `/listening` and `/reading` on :3000 at desktop and 375px widths; reset a level on a throwaway guest account and confirm its counts drop to 0.
- [ ] **Step 9: Commit** `feat(tcf): four-card listening and reading home`

---

### Task 4: Mock exam list page

**Files:**
- Modify: `src/lib/tcf/exam-progress.ts`, `src/lib/tcf/exam-progress.test.ts`
- Create: `src/app/(main)/listening/exams/page.tsx`, `src/app/(main)/reading/exams/page.tsx`
- Create: `src/app/(main)/_components/mock-exam-list.tsx` (client)

**Interfaces — Produces (used by Task 6 too):**
- `examProgressKey(owner: string, skill: "listening" | "reading", testLabel: string): string` — returns today's key format `${owner}:tcf-exam:${skill}:${testLabel}`.
- `encodeExamProgress(questionIds: string[], answers: ExamAnswers, remainingSeconds?: number): string` — stores `{ ids, answers, remainingSeconds, savedAt: Date.now() }`.
- `decodeExamRemaining(raw: string | null, questionIds: string[]): number | null` — whole seconds ≥ 0 when ids match, else null.
- `peekExamProgress(raw: string | null): { answered: number; savedAt: number | null } | null` — no id check (list page has no ids); null when unparsable or 0 answers.
- `EXAM_DURATION_SECONDS: Record<"listening" | "reading", number> = { listening: 35 * 60, reading: 60 * 60 }`.

- [ ] **Step 1: Failing test** in `exam-progress.test.ts`:

```ts
test("the timer survives a save and an old save has none", () => {
  const ids = ["a", "b"];
  assert.equal(decodeExamRemaining(encodeExamProgress(ids, { 0: 1 }, 1234), ids), 1234);
  assert.equal(decodeExamRemaining(JSON.stringify({ ids, answers: { 0: 1 } }), ids), null);
  assert.equal(decodeExamRemaining(encodeExamProgress(ids, { 0: 1 }, 1234), ["a", "c"]), null);
});
```

- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implement the four exports above. **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Pages** — both run `tcfPracticePageGate()` like `/listening`, then render a shared server component that loads `listTcfSets(skill)` and `getTcfProgressOverview(skill)` and passes plain rows to `MockExamList`: `{ id, label, free, locked, totalCount, examRuns, lastExam, bestExam }`.
- [ ] **Step 6: `MockExamList`** — header: "← {Skill}" link, `h1` "Mock exams" (no subtitle line); right tiles "Completed X / N" and "Best score" (best of `bestExam`, or `—`). Filter pills All / In progress / Not started / Completed with counts (local state). Status per row: Completed = `examRuns > 0`; In progress = `peekExamProgress(localStorage[examProgressKey(owner, skill, label)])` non-null (read in an effect via `useAccountId()`, wrapped in try/catch); else Not started. Groups "Free tests" / "Member tests", each a card with "Completed a / b". Row: name `Test {label}` + "39 questions" (use `totalCount`); status column (Not started / warning progress bar `n / 39 answered` / success `Score s / t · {Mon D}`); note column (`Best of {n} runs` or `Saved {Mon D}`); action pill Start / Continue / Retake → `/tcf/exam?skill=…&test={label}`. Locked rows: lock icon, "Members only", no action. Hide a group with no rows.
- [ ] **Step 7:** typecheck + lint clean; open `/listening/exams` as admin and as a guest.
- [ ] **Step 8: Commit** `feat(tcf): mock exam list page`

---

### Task 5: Practice shell and question-bank page

**Files:**
- Create: `src/app/tcf/_components/practice-shell.tsx`, `src/app/tcf/_components/question-bank-sidebar.tsx`, `src/app/tcf/_components/transcript-panel.tsx` (client)
- Modify: `src/app/tcf/drill/page.tsx`, `src/app/tcf/_components/drill-runner.tsx`, `src/app/tcf/_components/answer-details.tsx`, `src/app/tcf/_components/option-list.tsx` (scale only)
- Delete if unused afterwards: `src/app/tcf/_components/level-nav.tsx` (and `groupQuestionsByTest` + its test only if nothing else imports them)

**Interfaces:**
- `PracticeShell({ sidebar: ReactNode; children: ReactNode })` — `md:grid-cols-[320px_1fr]`, sidebar `bg-surface border-r border-border` sticky full-height with its own scroll; below `md` the sidebar stacks above the main column with its question grid inside a collapsed `<details>`.
- `QuestionBankSidebar({ skill, level, levels: TcfLevel[] /* with questions */, questions, currentIndex, onSelect, statusByQuestion, completedIds })` — "← {Skill}" link, title "Question bank", `"{level} · {label}"`, A1–C2 tabs (links to `/tcf/drill?skill=…&level=…`, current = `bg-foreground text-surface`), tiles "Not done" / "Done" (40px), "All questions" + count, 6-column grid of every question (correct green, to retry red, current blue outline, from `statusByQuestion`/`completedIds`) scrolling inside the sidebar, legend.
- `TranscriptPanel({ transcript: string | null; alwaysShow: boolean })` — tabs Français / English (English tab has a "Soon" chip); toolbar "Always show" switch (calls `setTranscriptAlwaysShow`, optimistic) and "Hide". Blurred French with centred dark pill "Show transcript" unless `alwaysShow` or revealed. English → `EmptyState tone="soon" title="English translation coming soon"` with action "Show French". `transcript === null` → `EmptyState tone="none" title="No transcript for this question"` "Listen to the audio; the explanation after you answer may still quote the key lines." — no blur, no reveal. Revealed state resets per question (key the panel by question id).

- [ ] **Step 1: Drill page** — drop `round`/`run` params and the round links; load `getTcfScheduledDrillQuestions(skill, level, "all")`; `initialIndex` = `?q=` position, else the first question whose learning status is `"unseen"`, else 0; key `DrillRunner` by `${skill}:${level}`; pass `transcriptAlwaysShow` from `getTranscriptAlwaysShow()`; remove the page header (the sidebar carries it); keep the empty state for a level with no questions.
- [ ] **Step 2: DrillRunner** — round layout renders inside `PracticeShell` with `QuestionBankSidebar` instead of `LevelNav`; drop `kind` from the props (mode is always `"drill"`; the `single` layout used by `/tcf/review` passes `mode` explicitly — keep its behaviour). Header: 40px question number (position in the level), `LevelBadge`, `"Test {label} · Q{n} · {status}"`, "Show answer" kept. Prompt 22px. For listening, `TranscriptPanel` between prompt and `QuestionMedia`. Summary screen: remove "10 more questions" (keep Review now / Back). Previous/Next stay.
- [ ] **Step 3: AnswerDetails** — new prop `showTranscript: boolean`; drill passes `false` (the panel already shows it), exam passes `true`.
- [ ] **Step 4: Scale** — `OptionList` rows 18px with 36px round letters; "I'm not sure" 16px. Keep the reading passage layout; no transcript panel for reading.
- [ ] **Step 5:** typecheck + lint clean. In the browser: `/tcf/drill?skill=listening&level=B2` lists all 130 and scrolls; answering marks the square; Show transcript / English placeholder / Always show (reload keeps it) work; a question without transcript shows the grey state; `/tcf/drill?q=<id>` deep link from the vocabulary page still lands on that question; `/tcf/review` single view unchanged.
- [ ] **Step 6: Commit** `feat(tcf): question bank practice in the new shell with transcript panel`

---

### Task 6: Mock exam page — shell and timer

**Files:**
- Modify: `src/app/tcf/exam/page.tsx`, `src/app/tcf/_components/exam-runner.tsx`
- Create: `src/app/tcf/_components/exam-sidebar.tsx`

**Interfaces — Consumes:** `PracticeShell` (Task 5), `examProgressKey`, `encodeExamProgress`, `decodeExamRemaining`, `EXAM_DURATION_SECONDS` (Task 4).

- [ ] **Step 1: Exam page** — no page header; the sidebar shows "← Mock exams" (`/{skill}/exams`), `Test {label}`, `"{Compréhension …} · exam mode"`. Not-found state unchanged.
- [ ] **Step 2: `ExamSidebar`** — timer tile (`bg-surface-blue`, "Time left", `mm:ss` in `font-mono` 34px, Pause/Resume pill; hidden after finish), tiles "Answered n / 39" and "Left", existing per-level grouped grid showing every number (answered = `bg-accent-soft`, current outline; after finish correct/incorrect as today), **no legend**, "Finish and see score" (`bg-foreground`) with the existing confirm.
- [ ] **Step 3: Timer in ExamRunner** — `remaining` starts at `decodeExamRemaining(saved, ids) ?? EXAM_DURATION_SECONDS[skill]`; ticks every second while not paused, not finished and the tab is visible; saved through `encodeExamProgress(ids, answers, remaining)` (save even with 0 answers once the timer has started); at 0 call the finish path **skipping** the unanswered-questions confirm. `restart()` resets to the full duration. Use `examProgressKey` instead of the inline key.
- [ ] **Step 4:** No transcript panel during the exam; after finish `AnswerDetails showTranscript`.
- [ ] **Step 5:** typecheck + lint clean. Browser: start G-1, answer 2, reload → answers and time restored; Pause stops the clock; temporarily set the duration to 5 s locally to see auto-submit (revert before commit); `/listening/exams` then shows G-1 as Completed with the score.
- [ ] **Step 6: Commit** `feat(tcf): mock exam page with timer in the practice shell`

---

### Task 7: Notebook link and final pass

**Files:**
- Modify: `src/app/tcf/review/page.tsx`

- [ ] **Step 1:** In the `/tcf/review` header, when `skill` is set, add an outline pill "Notebook" → `/{skill}/notebook`.
- [ ] **Step 2: Final check** — `npm run typecheck && npm run lint && npm test`; walk `/listening` → bank level → practice → back → Mock exams → G-1 → finish → list; same for `/reading`; one pass at 375px width; one pass as a guest. Report counts seen (levels, sets, mastered, to fix) with the output.
- [ ] **Step 3: Commit** `feat(tcf): notebook link on the mistakes page`
