# TCF Writing (mock exams, task bank, exam-style scoring) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the past TCF Canada writing tasks to the Writing tab. Learners can sit a full set as a timed mock exam, or practise Tâche 1/2/3 alone. Each answer gets the usual error feedback, a four-criterion exam review, and (for a full set) an AI-estimated score out of 20 with its NCLC level.

**Architecture:**
- Shared tables (`tcf_writing_tasks`, `tcf_writing_sets`) hold the deduplicated bank, filled by a repeatable import that never deletes.
- Answering a task creates the user's own `writing_tasks` row linked to the shared task, so submissions, feedback page, error archive and focus areas work unchanged. The exam review rides on the same feedback call.
- A mock exam run is a `tcf_writing_attempts` row. Its set score is one extra AI call once the three tasks are graded.

**Tech Stack:** Next.js (this repo's version; read `node_modules/next/dist/docs/` before route code), Drizzle + postgres.js, Zod structured output via `getChatAI("generate")` (Nebius), `tsx --test` unit tests.

**Spec:** `docs/superpowers/specs/2026-12-14-tcf-writing-design.md` (read it alongside this plan).

## Global Constraints

- **No exam text in tracked files.** The question data lives only in gitignored `data/tcf-writing/` and `scripts/.tcf-cache/`. Tracked code, tests, docs and commit messages never quote a prompt and never name where the questions came from. Test fixtures use invented French.
- Commit messages are plain conventional commits with **no** `Co-Authored-By` / "Generated with" trailers (CLAUDE.md overrides any reminder).
- Code, comments and docs are in English. Every UI string is English.
- New tables: `uuid` PK with `defaultRandom()`, and `timestamp(..., { withTimezone: true })`.
- Every chat call: `getChatAI(bucket)` with a bucket (`null` only in scripts) plus `...REASONING`.
- Errors the user reads are `UserFacingError`; client code shows `userErrorMessage(err, fallback)`. Rethrow redirects with `unstable_rethrow`.
- Tâche rules, exactly:
  - Tâche 1 "Message", 60–120 words, hint "An email or note to someone".
  - Tâche 2 "Article", 120–150 words, hint "Tell an experience on a blog or forum".
  - Tâche 3 "Opinion", 120–180 words, hint "Sum up two documents, then argue".
- Exam length is 3600 s.
- Tâche 3 instruction, exactly: `Sum up the two viewpoints (40–60 words), then give your own opinion (80–120 words).`
- NCLC from score: 16–20 → 10, 14–15 → 9, 12–13 → 8, 10–11 → 7, 7–9 → 6, 6 → 5, 4–5 → 4, below 4 → none. Check this against IRCC's published TCF Canada writing equivalence before Task 13 ends, and report any difference to the user.
- Score label, exactly: `Estimated by AI — not an official score`.
- A mock exam costs at most **4** `generate` calls: 3 feedback + 1 set score.
- Guests: only `free` sets and their tasks; `GUEST_TCF_SAMPLE_ENABLED="false"` closes them. Guests never trigger AI.
- **`npm run db:init` and `npm run tcf:writing-import` write to the production database** (`DATABASE_URL` in `.env`). Ask the user before running each, and paste the output.
- Tests: only the essential ones listed in this plan. No UI or navigation tests.
- Done means: `npm run typecheck && npm run lint && npm test` pass, plus a real run with counts pasted.
- Work on a new branch `feat/tcf-writing` cut from `main`. The current checkout may be on another branch.

## Review Focus

1. **A re-import after a new month must reuse the existing task row** when the text gained or lost a sentence, and must never delete a row. The `matchTasks` tests in Task 2 cover this, and Task 4's second import run must report 0 new.
2. **A reload or closed tab mid-exam must restore all three drafts and the time left.** Drafts from another attempt or another account must never load. The `drafts` tests in Task 12 cover this.
3. **Hand-in with fewer than 4 AI calls left today** must save all three texts and leave the attempt "not graded" with a retry, never a partial score. Task 7 adds `hasAiBudget`; Task 13 checks it by hand.
4. **A guest typing a member set or task id into the URL** must get "not found", never the text. Task 7's actions check scope, Task 7 extends `guard-coverage.test.ts`, and Task 13 checks it by hand.
5. **A task left empty at hand-in** must cost no AI call. It is marked "Not answered" and still scored with the others. The `attemptReadyToScore` tests in Task 6 cover this.

Also known: the sample-workspace exporter already throws if the sample author has TCF writing rows (`writing_tasks.tcf_writing_task_id` points at a `tcf_` table). Leave it as is: the sample author must not practise TCF writing.

---

### Task 1: Task-level bank file (local, not committed)

**Files:**
- Modify: `scripts/.tcf-cache/writing-merge.mjs` (gitignored one-off script)
- Output: `data/tcf-writing/bank.json` (gitignored)

**Interfaces:**
- Produces `bank.json`, read by Task 4:
  ```ts
  type BankFile = {
    version: 1;
    tasks: Array<{
      key: string;            // "t<tache>-<cluster index>", unique in the file
      tache: 1 | 2 | 3;
      fr: { prompt: string; title?: string; document1?: string; document2?: string };
      en: { prompt?: string; title?: string; document1?: string; document2?: string } | null;
      months: string[];       // distinct "YYYY-MM", newest first
    }>;
    sets: Array<{ tasks: [string, string, string]; months: string[] }>;
  };
  ```

- [ ] **Step 1:** Using the clusters `c1/c2/c3` already computed in the script, emit one task per cluster.
  - Pick the representative the same way sets do: a copy with an English translation first, then the most recent.
  - Tâche 3 `fr` keeps the title, document1 and document2, with `prompt` set to the original instruction if present, otherwise `""`.
  - Tâche 3 `en` is split with the existing `splitDocs` regex. If the split fails, set `en` to `null` for that task.
  - `months` is the distinct months of every member of the cluster.
- [ ] **Step 2:** Emit one set per existing group, referencing its three task keys and its distinct months. Write `data/tcf-writing/bank.json` next to `sets.json`.
- [ ] **Step 3:** Run it and check the counts.
  Run: `node scripts/.tcf-cache/writing-merge.mjs && node -e 'const b=require("./data/tcf-writing/bank.json");const c=t=>b.tasks.filter(x=>x.tache===t).length;console.log(c(1),c(2),c(3),b.sets.length,b.tasks.filter(x=>!x.en).length)'`
  Expected: `260 261 292 357 <n>`, where `<n>` is the number of tasks without English. Report `<n>`.
- [ ] **Step 4:** Confirm nothing is staged or tracked.
  Run: `git status --porcelain data scripts/.tcf-cache`
  Expected: empty output. No commit for this task.

### Task 2: Pure helpers: Tâche rules, NCLC, text matching, import plan

**Files:**
- Create: `src/lib/tcf-writing/constants.ts`, `src/lib/tcf-writing/nclc.ts`, `src/lib/tcf-writing/similarity.ts`, `src/lib/tcf-writing/import-plan.ts`
- Test: `src/lib/tcf-writing/nclc.test.ts`, `src/lib/tcf-writing/import-plan.test.ts`
- Also commit: `docs/superpowers/specs/2026-12-14-tcf-writing-design.md`, `docs/superpowers/plans/2026-12-14-tcf-writing.md`

**Interfaces:**
- Produces, in `constants.ts`:
  - `type Tache = 1 | 2 | 3`
  - `TACHES: readonly Tache[]`
  - `TACHE_RULES: Record<Tache, { kind: "Message" | "Article" | "Opinion"; minWords: number; maxWords: number; hint: string }>`
  - `WRITING_EXAM_SECONDS = 3600`
  - `TACHE3_INSTRUCTION`, `SCORE_LABEL`
  - `EXAM_AI_CALLS = 4`
  - `formatMonth(month: "YYYY-MM"): string`, giving `"December 2026"` (en-US, UTC)
- Produces, in `nclc.ts`: `nclcForScore(score: number): number | null`.
- Produces, in `similarity.ts`:
  - `shingles(text: string): Set<string>`
  - `containment(a: Set<string>, b: Set<string>): number`
  - `MATCH_THRESHOLD = 0.6`
- Produces, in `import-plan.ts`:
  - `matchTasks(existing: Array<{ id: string; tache: Tache; matchText: string }>, incoming: Array<{ key: string; tache: Tache; matchText: string }>): Map<string, string | null>`
  - `pickFreeSets(sets: Array<{ key: string; month: string; translated: boolean }>): string[]`
  - `matchText(task: { tache: Tache; fr: { prompt: string; document1?: string; document2?: string } }): string`: the prompt for Tâches 1–2; `document1 + " " + document2` for Tâche 3.

- [ ] **Step 1: Write the failing tests** (invented French only):

```ts
test("nclcForScore follows the TCF Canada writing table", () => {
  const cases: Array<[number, number | null]> = [[20,10],[16,10],[15,9],[14,9],[13,8],[12,8],[11,7],[10,7],[9,6],[7,6],[6,5],[5,4],[4,4],[3,null],[0,null]];
  for (const [score, nclc] of cases) assert.equal(nclcForScore(score), nclc, `score ${score}`);
  assert.throws(() => nclcForScore(21), RangeError);
  assert.throws(() => nclcForScore(7.5), RangeError);
});

const BASE = "Vous organisez une fête pour l'anniversaire de votre voisine et vous invitez tous les habitants de l'immeuble à venir samedi soir dans la cour.";
test("matchTasks reuses a row when a sentence was added or accents differ", () => {
  const plan = matchTasks(
    [{ id: "row-1", tache: 1, matchText: BASE }],
    [
      { key: "a", tache: 1, matchText: `${BASE} Précisez l'heure et ce que chacun doit apporter.` },
      { key: "b", tache: 1, matchText: BASE.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase() },
      { key: "c", tache: 2, matchText: BASE },
      { key: "d", tache: 1, matchText: "Racontez votre premier jour dans une nouvelle ville et expliquez ce qui vous a surpris." },
    ],
  );
  assert.equal(plan.get("a"), "row-1");
  assert.equal(plan.get("b"), "row-1");
  assert.equal(plan.get("c"), null); // another Tâche never matches
  assert.equal(plan.get("d"), null);
});

test("pickFreeSets takes the two newest translated sets from different months", () => {
  assert.deepEqual(
    pickFreeSets([
      { key: "s1", month: "2026-12", translated: false },
      { key: "s2", month: "2026-12", translated: true },
      { key: "s3", month: "2026-12", translated: true },
      { key: "s4", month: "2026-11", translated: true },
    ]),
    ["s2", "s4"],
  );
});
```

- [ ] **Step 2:** Run `npx tsx --test src/lib/tcf-writing/*.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement. `shingles`/`containment` port the merge script's rule exactly:
  - Normalise: NFD, strip combining marks, lowercase, non-alphanumerics to a space, trim.
  - Shingles are word trigrams. Text under 3 words becomes one shingle.
  - Containment is |a∩b| / min(|a|,|b|). When the smaller set has under 5 shingles, it is 1 only if the sets are identical, otherwise 0.

  `matchTasks` gives each incoming task the same-Tâche existing row with the highest containment ≥ `MATCH_THRESHOLD`, or `null`. `pickFreeSets` sorts by month descending then key, and returns at most 2 keys with distinct months. `nclcForScore` throws `RangeError` unless the score is an integer from 0 to 20.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/lib/tcf-writing docs/superpowers/specs/2026-12-14-tcf-writing-design.md docs/superpowers/plans/2026-12-14-tcf-writing.md
git commit -m "feat(tcf-writing): add task rules, NCLC table and import matching"
```

### Task 3: Schema and migration

**Files:**
- Modify: `src/lib/db/schema.ts` (new tables after the TCF block; columns on `writingTasks` and `submissions`)
- Create: `drizzle/0050_*.sql` (generated)
- Modify: `CLAUDE.md` (Database section: 52 → 55 tables; add a "TCF writing" group line)

**Interfaces:**
- Produces (Drizzle names):
  - `tcfWritingTasks`: `id`, `tache` integer with a check `in (1,2,3)`, `promptFr` text notNull, `title`/`document1`/`document2` text nullable, `translationEn` jsonb `$type<WritingTranslation>()` nullable, `lastSeen` text notNull ("YYYY-MM"), `timesSeen` integer notNull, `monthsSeen` jsonb `$type<string[]>()` notNull, `createdAt`, `updatedAt`. Index on `(tache, lastSeen)`.
  - `tcfWritingSets`: `id`, `task1Id`/`task2Id`/`task3Id` uuid notNull → `tcfWritingTasks.id` (on delete restrict), `month` text notNull, `number` integer notNull, `free` boolean notNull default false, `createdAt`. Unique on `(task1Id, task2Id, task3Id)` and on `(month, number)`.
  - `tcfWritingAttempts`: `id`, `userId` → users notNull, `setId` → sets (on delete set null), `status` text notNull default `'in_progress'` with a check in `('in_progress','grading','scoring','done','failed')`, `startedAt` notNull defaultNow, `finishedAt`, `submission1Id`/`submission2Id`/`submission3Id` text → `submissions.id` (on delete set null), `score` integer, `nclc` integer, `scoreReason` text. Index on `(userId, setId)`.
  - `writingTasks.tcfWritingTaskId`: uuid → `tcfWritingTasks.id` (on delete set null), nullable.
  - `submissions.examReview`: jsonb `$type<ExamReview>()`, nullable. Import the type from `@/lib/ai/feedback`; Task 5 defines it. Until then, declare `ExamReview` in `src/lib/ai/feedback.ts` as the type in Task 5's Interfaces.
  - Exported types: `WritingTranslation = { prompt?: string; title?: string; document1?: string; document2?: string }`, `TcfWritingTask`, `TcfWritingSet`, `TcfWritingAttempt`.

- [ ] **Step 1:** Edit the schema as above.
- [ ] **Step 2:** Run `npm run db:generate`. Expected: one new file `drizzle/0050_*.sql`. Read it: it may only `CREATE TABLE`, `ALTER TABLE … ADD COLUMN` (nullable), and add indexes, constraints and foreign keys. No `DROP`, no `NOT NULL` on existing columns.
- [ ] **Step 3:** Run `npm test`. Expected: PASS. `owned-tables` picks up `tcf_writing_attempts` through `user_id`, and the sample-format test still excludes `tcf_` tables.
- [ ] **Step 4:** Ask the user, then run `npm run db:init`. Expected: the migration is reported as applied. Paste the output.
- [ ] **Step 5: Commit**

```bash
git add src/lib/db/schema.ts drizzle CLAUDE.md
git commit -m "feat(tcf-writing): add writing bank, set and attempt tables"
```

### Task 4: Repeatable import

**Files:**
- Create: `scripts/import-tcf-writing.ts`
- Modify: `package.json` (`"tcf:writing-import": "tsx scripts/import-tcf-writing.ts"`), `CLAUDE.md` (Commands: one line for the new script)

**Interfaces:**
- Consumes:
  - `BankFile` (Task 1); parse it with a Zod schema local to the script.
  - `matchTasks`, `pickFreeSets`, `matchText` (Task 2).
  - The Task 3 tables.
- Pattern: follow `scripts/translate-tcf-transcripts.ts` (`dotenv`, own `postgres` + `drizzle` client, `getChatAI(null)`).
- CLI: `npm run tcf:writing-import [-- --file <path>] [-- --dry-run]`. The default file is `data/tcf-writing/bank.json`.

- [ ] **Step 1:** Implement the import in this order:
  1. Load the bank file and the existing tasks.
  2. Run `matchTasks`.
  3. For each matched row, update `lastSeen`, `timesSeen` (= number of distinct months, merged with the row's existing months) and `monthsSeen`. Insert the unmatched tasks.
  4. Translate every task still missing `translationEn`, one Nebius call each. Keep the Tâche 3 parts: the call returns JSON `{ title, document1, document2 }`, using `MODELS.enrich`, temperature 0.2. A failure is counted and skipped, never fatal.
  5. Map sets to `[task1Id, task2Id, task3Id]`. Insert new triples with `month` = newest month and `number` = the next free number in that month. When an existing set's newest month changed, move it and give it the next free number there.
  6. If no set is `free`, mark the keys from `pickFreeSets` (`translated` = the source had English for all three tasks).

  Wrap every write in one transaction. **Never delete.** `--dry-run` prints the counts and writes nothing.
- [ ] **Step 2:** Print one summary line, for example `tasks: new 813 / updated 0 / unchanged 0 · sets: new 357 / moved 0 / unchanged 0 · translations: made N / failed 0 · free sets: 2`.
- [ ] **Step 3:** Run `npm run tcf:writing-import -- --dry-run`. Expected: `tasks: new 813`, `sets: new 357`, nothing written. Paste the line.
- [ ] **Step 4:** Ask the user, then run `npm run tcf:writing-import`. Expected: the same counts, plus translations made. Paste the line.
- [ ] **Step 5:** Run it again. Expected: `tasks: new 0 … · sets: new 0 / moved 0 …`, translations made 0. This proves the import is idempotent. Paste the line.
- [ ] **Step 6: Commit**

```bash
git add scripts/import-tcf-writing.ts package.json CLAUDE.md
git commit -m "feat(tcf-writing): add repeatable bank import"
```

### Task 5: Exam review on feedback, and a shared feedback runner

**Files:**
- Modify: `src/lib/ai/feedback.ts`
- Create: `src/lib/writing/feedback-runner.ts` (`import "server-only"`)
- Create: `src/lib/tcf-writing/writing-task.ts` (`import "server-only"`)
- Modify: `src/lib/actions/tasks.ts` (`createSubmission` and `regenerateFeedback` use the runner; `persistFeedback` moves to the runner)

**Interfaces:**
- Produces, in `feedback.ts`:
  - `EXAM_CRITERIA = ["task", "organisation", "vocabulary", "grammar"] as const`
  - `EXAM_CRITERION_LABELS` = `{ task: "Task completion", organisation: "Organisation and coherence", vocabulary: "Vocabulary range", grammar: "Grammar accuracy" }`
  - `ExamReview = Record<(typeof EXAM_CRITERIA)[number], { rating: number; comment: string }>`, with rating an integer from 0 to 5
  - `ExamContext = { tache: Tache; minWords: number; maxWords: number; wordCount: number }`
  - `generateFeedback(taskPrompt, targetWords, targetGrammar, level, contentFr, exam?: ExamContext): Promise<FeedbackResult>`, where `FeedbackResult` gains an optional `exam_review?: ExamReview`
- Produces, in `feedback-runner.ts`:
  - `persistFeedback(userId, submissionId, content, feedback): Promise<void>`. Moved verbatim; it also sets `examReview: feedback.exam_review ?? null`.
  - `saveSubmission(opts: { userId: string; taskId: string; contentFr: string; withAi: boolean }): Promise<string>`. It enforces `ESSAY_MAX_CHARS`, NFC-normalises, inserts as `pending` or `members_only`, revalidates `/today` and `/progress`, and returns the id.
  - `runFeedback(userId: string, submissionId: string): Promise<boolean>`. It loads the submission and task. When `task.tcfWritingTaskId` is set, it passes `tcfPromptForAi(tcfTask)` as the prompt, `"B2"` as the level, and an `ExamContext`. It deletes old errors, persists, and returns true. On any error it sets `failed` and returns false.
- Produces, in `writing-task.ts`:
  - `tcfPromptForAi(task: TcfWritingTask): string`. For Tâches 1–2 this is the prompt. For Tâche 3 it is the title, `TACHE3_INSTRUCTION`, then `Document 1:` …, then `Document 2:` ….
  - `ensureWritingTask(userId: string, task: TcfWritingTask): Promise<string>`. It finds or creates the user's `writing_tasks` row for this TCF task:
    - `promptEn` is the prompt for Tâches 1–2, or `"<title> — " + TACHE3_INSTRUCTION` for Tâche 3.
    - `difficulty` is `"B2"`.
    - Word limits come from `TACHE_RULES`.
    - Target arrays are empty.

- [ ] **Step 1:** Add the exam schema.
  - With `exam`, parse against `FeedbackSchema.extend({ exam_review: ExamReviewSchema })`.
  - Append system rules that judge the text as a TCF Canada examiner would for this Tâche, using the given word count. Tâche 3 must contain a summary of both documents (40–60 words) and then an opinion (80–120 words).
  - Each comment is one English sentence.
- [ ] **Step 2:** Move `persistFeedback` and create `saveSubmission` and `runFeedback`. `createSubmission` keeps its exported signature and its `requireFeature("writing")` / `assertAiBudget("generate")` calls, and its `after()` calls `runFeedback`. `regenerateFeedback` calls `runFeedback` and returns `{ ok }`.
- [ ] **Step 3:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass, including `guard-coverage.test.ts` unchanged.
- [ ] **Step 4:** Check the browser, against the dev server or the user's `:3000`. Quick write submits and the feedback page renders as before. Paste a screenshot.
- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/feedback.ts src/lib/writing/feedback-runner.ts src/lib/tcf-writing/writing-task.ts src/lib/actions/tasks.ts
git commit -m "feat(tcf-writing): add exam review to feedback and share the feedback runner"
```

### Task 6: Set score

**Files:**
- Create: `src/lib/ai/writing-score.ts`, `src/lib/tcf-writing/scoring.ts` (`import "server-only"` except the pure function)
- Create: `src/lib/tcf-writing/attempt-state.ts` (pure)
- Test: `src/lib/tcf-writing/attempt-state.test.ts`
- Modify: `src/lib/actions/tasks.ts` (`regenerateFeedback` calls `scoreAttemptContaining` after a successful run)

**Interfaces:**
- Produces:
  - `scoreWritingSet(tasks: Array<{ tache: Tache; prompt: string; text: string | null; review: ExamReview | null }>): Promise<{ score: number; reason: string }>`. It uses `getChatAI("generate")`, `MODELS.feedback`, Zod `{ score: int 0–20, reason: string }` and temperature 0.2. A `null` text is "not answered".
  - `attemptReadyToScore(statuses: Array<string | null>): "wait" | "score" | "empty" | "failed"`. `null` is an empty task with no submission.
  - `maybeScoreAttempt(userId: string, attemptId: string): Promise<void>`:
    - Claims the attempt with `UPDATE … SET status='scoring' WHERE id=? AND user_id=? AND status IN ('grading','failed') RETURNING id`. If nothing is claimed, it returns.
    - On "score", it calls `scoreWritingSet` and writes `score`, `nclc = nclcForScore(score)`, `scoreReason`, `status='done'` and `finishedAt`.
    - On "empty", it writes score 0, no AI, status `done`.
    - On "wait", it puts the status back to `grading`. On "failed" or an error, it sets `failed`.
  - `scoreAttemptContaining(userId: string, submissionId: string): Promise<void>`. It finds the attempt whose `submission1/2/3Id` equals the id and calls `maybeScoreAttempt`.

- [ ] **Step 1: Write the failing test**

```ts
test("attemptReadyToScore", () => {
  assert.equal(attemptReadyToScore(["ready", "ready", "ready"]), "score");
  assert.equal(attemptReadyToScore(["ready", null, "ready"]), "score"); // empty task: no call, still scored
  assert.equal(attemptReadyToScore([null, null, null]), "empty");
  assert.equal(attemptReadyToScore(["ready", "pending", "ready"]), "wait");
  assert.equal(attemptReadyToScore(["ready", "failed", "ready"]), "failed");
  assert.equal(attemptReadyToScore(["pending", "failed", null]), "wait");
});
```

- [ ] **Step 2:** Run `npx tsx --test src/lib/tcf-writing/attempt-state.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the rule: "wait" if anything is `pending`; otherwise "failed" if anything is `failed`; otherwise "empty" if everything is `null`; otherwise "score". Then implement `scoreWritingSet`, `maybeScoreAttempt` and `scoreAttemptContaining`, and add the `regenerateFeedback` hook.
- [ ] **Step 4:** Run the test and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/writing-score.ts src/lib/tcf-writing/scoring.ts src/lib/tcf-writing/attempt-state.ts src/lib/tcf-writing/attempt-state.test.ts src/lib/actions/tasks.ts
git commit -m "feat(tcf-writing): score a finished set and map it to NCLC"
```

### Task 7: Server actions and guards

**Files:**
- Create: `src/lib/actions/tcf-writing.ts` (`"use server"`)
- Modify: `src/lib/access/ai-guard.ts` (add `hasAiBudget`)
- Modify: `src/lib/access/guard-coverage.test.ts`

**Interfaces:**
- Consumes:
  - `requireTcfPractice()` and `isSetInScope` (existing)
  - `saveSubmission`, `runFeedback` (Task 5)
  - `ensureWritingTask` (Task 5)
  - `maybeScoreAttempt` (Task 6)
- Produces, in `ai-guard.ts`: `hasAiBudget(bucket: AiBucket, calls: number): Promise<boolean>`. Admins and guests get true; members check `peekRateLimit(key, window, AI_DAILY_LIMITS[bucket] - (calls - 1))`.
- Produces (every export calls `requireTcfPractice()`; a sample-only caller sees only tasks of `free` sets):
  - `type AttemptStatus = "in_progress" | "grading" | "scoring" | "done" | "failed"`
  - `type WritingTaskText = { id; tache: Tache; promptFr; title; document1; document2; translationEn: WritingTranslation | null; lastSeen; timesSeen }`
  - `getWritingHome(): Promise<{ taches: Array<{ tache: Tache; total: number; done: number }>; quickStart: { tache: Tache; taskId: string } | null; setsTotal: number; setsCompleted: number; newestMonth: string | null; lastResult: { attemptId: string; score: number; nclc: number | null; month: string; number: number; finishedAt: Date } | null }>`
    - "done" means the user has a submission whose `writing_tasks.tcf_writing_task_id` is that task.
    - Quick start is the Tâche of the latest TCF submission, at its first not-done task in newest-first order.
  - `listWritingBank(tache: Tache): Promise<Array<{ id: string; lastSeen: string; timesSeen: number; done: boolean }>>`. Order: `lastSeen` desc, `timesSeen` desc, `id`.
  - `getWritingTask(id: string): Promise<WritingTaskText | null>`. Returns null when the id is unknown, malformed or out of scope.
  - `submitWritingBankTask(tcfTaskId: string, contentFr: string): Promise<void>`:
    - Calls `requireFeature("writing")`, and calls `assertAiBudget("generate")` when `withAi`.
    - Then `ensureWritingTask`, `saveSubmission`, `after(runFeedback)` when `withAi`, and redirect to `/practice/<id>/feedback`.
  - `listWritingSets(): Promise<Array<{ id; month; number; free; locked: boolean; latest: { attemptId; status: AttemptStatus; score: number | null; nclc: number | null } | null; best: { score: number; nclc: number | null } | null }>>`. Order: month desc, number asc.
  - `startWritingExam(setId: string): Promise<string>`. Refuses (`AuthenticationError("FEATURE_LOCKED")`) when the set is out of scope. Returns the caller's `in_progress` attempt for the set, or inserts one.
  - `getWritingExam(attemptId: string): Promise<{ attemptId; status: AttemptStatus; set: { id; month; number }; tasks: [WritingTaskText, WritingTaskText, WritingTaskText] } | null>`. Own attempts only.
  - `handInWritingExam(attemptId: string, texts: [string, string, string]): Promise<void>`:
    - Accepted only while the attempt is `in_progress`.
    - `ESSAY_MAX_CHARS` applies to each text.
    - Each non-empty text gets `ensureWritingTask` and `saveSubmission`. An empty text leaves its slot null.
    - Members with `hasAiBudget("generate", EXAM_AI_CALLS)`: status `grading`, then one `after()` that runs `Promise.all(runFeedback…)` followed by `maybeScoreAttempt`.
    - Members without budget: submissions marked `failed`, attempt `failed`, no AI.
    - Guests: submissions saved as `members_only`, attempt `done` with a null score, no AI.
    - Redirects to `/practice/exams/<attemptId>`.
  - `getWritingExamResult(attemptId: string): Promise<{ attemptId; status: AttemptStatus; score: number | null; nclc: number | null; scoreReason: string | null; set: { month; number } | null; tasks: Array<{ task: WritingTaskText; submission: { id: string; wordCount: number; feedbackStatus: string; examReview: ExamReview | null } | null }> } | null>`
  - `retryWritingExamGrading(attemptId: string): Promise<{ ok: boolean }>`. Calls `requireFeature("ai")` and `assertAiBudget("generate")`, re-runs `runFeedback` for `failed` submissions, then `maybeScoreAttempt`.

- [ ] **Step 1:** Add tests to `guard-coverage.test.ts`:
  - A test that every export of `src/lib/actions/tcf-writing.ts` contains `requireTcfPractice()` (same shape as the `tcf.ts` test).
  - Add `["src/lib/actions/tcf-writing.ts", "submitWritingBankTask"]` and `["src/lib/actions/tcf-writing.ts", "retryWritingExamGrading"]` to `AI_BUDGET_EXPORTS`.
  - A test that `handInWritingExam`'s body contains `hasAiBudget(`.
- [ ] **Step 2:** Run `npx tsx --test src/lib/access/guard-coverage.test.ts`. Expected: FAIL (file missing).
- [ ] **Step 3:** Implement `hasAiBudget` and the actions. Revalidate `/practice` and `/practice/exams` after writes.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/lib/actions/tcf-writing.ts src/lib/access/ai-guard.ts src/lib/access/guard-coverage.test.ts
git commit -m "feat(tcf-writing): add bank, exam and result actions with guest scope"
```

### Task 8: Writing tab routing and the Writing home cards

**Files:**
- Modify: `src/lib/navigation.ts`. In `activeSkill`, a path within `/tcf/writing` returns `"writing"`. Also update the doc comment.
- Create: `src/app/(main)/practice/_components/task-practice-card.tsx` (modelled on `(main)/_components/question-bank-card.tsx`)
- Create: `src/app/(main)/practice/_components/writing-exams-card.tsx` (modelled on `(main)/_components/mock-exams-card.tsx`, using `HomeCard`/`StatTile`/`BigNumber`)
- Modify: `src/app/(main)/practice/page.tsx`

**Interfaces:**
- Consumes: `getWritingHome()` (Task 7). When `requireTcfPractice` would refuse (scope "none"), render the page without the two new cards. Check with `tcfAccessFor(user.access, guestTcfSampleEnabled())` and don't call the action.

- [ ] **Step 1:** Build the Task practice card.
  - Title: `Task practice · Train by task`.
  - Quick start panel: title "Quick start", line "Picks up where you left off, new tasks first.", and a button `Continue Tâche n` linking to `/tcf/writing/bank?tache=n&q=<taskId>`. With no history the button reads `Start Tâche 1` and links to `/tcf/writing/bank?tache=1`.
  - Three tiles, each linking to `/tcf/writing/bank?tache=n`: big `Tâche n`, `<kind> · <min>–<max> words`, `<done> / <total>` with a progress bar, and the hint.
- [ ] **Step 2:** Build the Mock exams card, linking to `/practice/exams`.
  - "Sets completed": `x / total` and `Newest: <formatMonth>`.
  - "Last result": `<score> / 20` and `NCLC <n> · <Mon d>`. With no result: `—` and `No full set finished yet`.
- [ ] **Step 3:** Change the page order to: subtitle `Expression écrite · <sets> exam sets · <tasks> tasks, with feedback that classifies every error`, then Task practice (full width), then a row of [Mock exams | Write your own], then [Recent feedback | Recent focus areas]. Guest-specific sections stay as they are, below the new cards.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint`. Open `/practice` as a member and compare it with sketch 1 (`.superpowers/brainstorm/93082-1797280051/content/writing-overview-v2.html`). Screenshot it.
- [ ] **Step 5: Commit**

```bash
git add src/lib/navigation.ts "src/app/(main)/practice"
git commit -m "feat(tcf-writing): add task practice and mock exam cards to Writing home"
```

### Task 9: Feedback page for TCF tasks

**Files:**
- Modify: `src/lib/actions/tasks.ts`. `getSubmissionWithFeedback` also returns `tcfTask: TcfWritingTask | null`, loaded by `task.tcfWritingTaskId`.
- Create: `src/app/(main)/practice/[submissionId]/feedback/_components/tcf-task-excerpt.tsx` (same frame as `source-excerpt.tsx`)
- Create: `src/app/(main)/practice/[submissionId]/feedback/_components/exam-review-card.tsx`
- Modify: `src/app/(main)/practice/[submissionId]/feedback/page.tsx`

- [ ] **Step 1:** When `tcfTask` is set, the header line shows `TCF · Tâche n` in place of the document title. The left column shows `TcfTaskExcerpt`, which renders the prompt, or for Tâche 3 the title and both documents, in `.reading-prose`. That replaces `SourceExcerpt`.
- [ ] **Step 2:** `ExamReviewCard` appears above `FeedbackPanel` in the right column when `submission.examReview` is set. Title "Exam review", then four rows: `EXAM_CRITERION_LABELS[k]` with its comment. Ratings are not shown.
- [ ] **Step 3:** Run `npm run typecheck && npm run lint`. A non-TCF feedback page must render exactly as before; screenshot it.
- [ ] **Step 4: Commit**

```bash
git add src/lib/actions/tasks.ts "src/app/(main)/practice/[submissionId]/feedback"
git commit -m "feat(tcf-writing): show the TCF prompt and exam review on feedback"
```

### Task 10: Task bank page

**Files:**
- Create: `src/app/tcf/writing/bank/page.tsx`
- Create: `src/app/tcf/_components/writing-prompt.tsx`. Props: `{ task: WritingTaskText; showTranslation: boolean }`. Prompt in `.reading-prose`. For Tâche 3: the title, `TACHE3_INSTRUCTION`, and the two documents side by side, labelled `Document 1` / `Document 2`. The translation panel (`bg-surface-muted`, label "Translation") renders only when `showTranslation`.
- Create: `src/app/tcf/_components/writing-bank-sidebar.tsx` (modelled on `question-bank-sidebar.tsx`, keeping its collapsible grid below `md`)
- Create: `src/app/tcf/_components/writing-bank-runner.tsx` (client; uses `PracticeShell`, `SidebarStat`)
- Modify: `src/app/(main)/practice/_components/writing-form.tsx`. Add an optional `onSubmit?: (text: string) => Promise<void>`, defaulting to `createSubmission(taskId, text)`.
- Modify: `src/lib/access/guard-coverage.test.ts`. Add the page to the "tcf pages gate through the practice scope" list.

**Interfaces:**
- Consumes: `listWritingBank`, `getWritingTask`, `submitWritingBankTask` (Task 7).
- URL: `/tcf/writing/bank?tache=1|2|3&q=<taskId>`. An invalid `tache` means 1. A `q` outside the list falls back to the first not-done task, else the first. If the list is empty, show the same dashed empty state as the drill page.

- [ ] **Step 1:** Page: call `tcfPracticePageGate()` (return `locked`), then load the list and the current task.
- [ ] **Step 2:** Sidebar:
  - Back link `Writing` to `/practice`, `h2` "Task bank", meta `Tâche n · <kind> · <min>–<max> words`.
  - Links for Tâche 1/2/3, with the current one styled like the active level tab.
  - `SidebarStat` "Not done" and "Done".
  - `All tasks · newest first`, the total, and a numbered grid: done uses the success style, current uses `border-2 border-primary`.
  - Legend: Done / Current.
- [ ] **Step 3:** Main area:
  - Header: the number in display font, a `Tâche n` chip, and `Last seen <formatMonth> · appeared N×`.
  - A `Show translation` / `Hide translation` outline button (Eye icon), absent when `translationEn` is null. Hidden by default.
  - `WritingPrompt`, a "Your response" label, then `WritingForm` with `minWordCount`/`maxWordCount` from `TACHE_RULES` and `onSubmit={(t) => submitWritingBankTask(task.id, t)}`.
  - Previous / Next as links with `?q=`, and `n / total` between them.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 5:** As a member, open `/tcf/writing/bank?tache=2`. The Writing tab is highlighted. Toggle the translation, submit about 120 words, and confirm the feedback page shows "Exam review" with four lines. Screenshot it.
- [ ] **Step 6: Commit**

```bash
git add src/app/tcf "src/app/(main)/practice/_components/writing-form.tsx" src/lib/access/guard-coverage.test.ts
git commit -m "feat(tcf-writing): add the task bank page"
```

### Task 11: Mock exam list

**Files:**
- Create: `src/app/(main)/practice/exams/page.tsx`
- Create: `src/app/(main)/practice/exams/_components/writing-exam-list.tsx` (client; modelled on `(main)/_components/mock-exam-list.tsx`, with the same filter chips and row layout)
- Create: `src/app/(main)/practice/exams/_components/start-exam-button.tsx` (client; calls `startWritingExam`, then `router.push("/tcf/writing/exam?attempt=" + id)`, showing errors via `userErrorMessage`)
- Modify: `src/lib/access/guard-coverage.test.ts` (add this page to the practice-scope page list)

- [ ] **Step 1:** Page: call `tcfPracticePageGate()`, then `listWritingSets()`.
  - Header: crumb `Writing` → `/practice`, and `h1` "Mock exams" with the same classes as `/reading/exams`.
  - Stat boxes: "Completed" `x / total`, and "Best result" `NCLC n` or `—`.
- [ ] **Step 2:** List:
  - Filters: All / In progress (`in_progress`) / Not started / Completed (`done`). Rows with `grading`, `scoring` or `failed` count under Completed.
  - Groups by `formatMonth(month)`, each with `Completed x / y` on the right.
  - Row: `Set n`, `3 tasks · 60 min`, and a status:
    - "Not started"
    - In progress: an amber bar plus `k / 3 tasks written`, from `peekDrafts` (Task 12). Show "In progress" until Task 12 lands.
    - "Grading…"
    - `Completed` chip plus `NCLC n` chip
    - "Not graded"
  - Button: Start (`strong`), Continue (`default`, a link to the runner), View result (`outline`, link to `/practice/exams/<attemptId>`).
  - Locked rows use the same lock treatment as the Reading list.
- [ ] **Step 3:** Run `npm run typecheck && npm run lint && npm test`. Open `/practice/exams` as a member and compare with sketch 2. Screenshot it.
- [ ] **Step 4: Commit**

```bash
git add "src/app/(main)/practice/exams" src/lib/access/guard-coverage.test.ts
git commit -m "feat(tcf-writing): add the mock exam list"
```

### Task 12: Taking a mock exam, and its result

**Files:**
- Create: `src/lib/tcf-writing/drafts.ts` (pure)
- Test: `src/lib/tcf-writing/drafts.test.ts`
- Create: `src/app/tcf/writing/exam/page.tsx`, `src/app/tcf/_components/writing-exam-runner.tsx`, `src/app/tcf/_components/writing-exam-sidebar.tsx` (modelled on `exam-runner.tsx` / `exam-sidebar.tsx`; reuse `formatClock` and `PracticeShell`)
- Create: `src/app/(main)/practice/exams/[attemptId]/page.tsx`, `src/app/(main)/practice/exams/[attemptId]/_components/result-poller.tsx` (client; `router.refresh()` every 5 s while `grading`/`scoring`, like `feedback-pending.tsx`), `.../_components/retry-grading-button.tsx`
- Modify: `src/app/(main)/practice/exams/_components/writing-exam-list.tsx` (show `k / 3 tasks written` from `peekDrafts`)
- Modify: `src/lib/access/guard-coverage.test.ts` (add both new pages to the practice-scope page list)

**Interfaces:**
- Produces, in `drafts.ts`:
  - `type ExamDrafts = { texts: [string, string, string]; remaining: number }`
  - `draftKey(owner: string, attemptId: string): string`, which returns `` `${owner}:tcf-writing-exam:${attemptId}` ``
  - `encodeDrafts(d: ExamDrafts): string`
  - `decodeDrafts(raw: string | null): ExamDrafts | null`
  - `peekDrafts(raw: string | null): { written: number } | null`

- [ ] **Step 1: Write the failing test**

```ts
test("drafts round-trip and reject anything else", () => {
  const d = { texts: ["Bonjour Paul,", "", "Selon le premier document…"] as [string, string, string], remaining: 1234 };
  assert.deepEqual(decodeDrafts(encodeDrafts(d)), d);
  assert.equal(decodeDrafts(null), null);
  assert.equal(decodeDrafts("not json"), null);
  assert.equal(decodeDrafts(JSON.stringify({ texts: ["a", "b"], remaining: 10 })), null);
  assert.equal(decodeDrafts(JSON.stringify({ texts: ["a", "b", "c"], remaining: 99999 }))!.remaining, 3600);
  assert.equal(decodeDrafts(JSON.stringify({ texts: ["a", "b", "c"], remaining: -5 }))!.remaining, 0);
  assert.deepEqual(peekDrafts(encodeDrafts(d)), { written: 2 });
  assert.notEqual(draftKey("user-a", "att-1"), draftKey("user-b", "att-1"));
});
```

- [ ] **Step 2:** Run `npx tsx --test src/lib/tcf-writing/drafts.test.ts`. Expected: FAIL. Implement it. Expected: PASS.
- [ ] **Step 3:** Exam page `/tcf/writing/exam?attempt=<id>`:
  - Call `tcfPracticePageGate()`, then `getWritingExam`.
  - If the attempt is missing, show the dashed "not found" state with a link to `/practice/exams`.
  - If the status is not `in_progress`, `redirect` to the result page.
- [ ] **Step 4:** Runner sidebar:
  - Back link `Mock exams`, `h2` `<formatMonth> · Set n`, and `Expression écrite · exam mode`.
  - Timer box as in the Reading exam (danger colour at ≤ 60 s, Pause/Resume).
  - Three task buttons: `Tâche n`, `<kind> · <min>–<max> words`, and a live word count. The count gets `✓` in success colour when in range, and warning colour when below the minimum and not empty. The current task is outlined in primary.
  - Bottom: `Finish and get feedback` (`strong`, `lg`). If any text is empty, the first click shows `<n> task(s) empty. Finish anyway?` and the button becomes `Yes, finish and get feedback`.
- [ ] **Step 5:** Runner main area:
  - Header: number, `Tâche n` chip, `Task n of 3 · <min>–<max> words`.
  - `WritingPrompt` with `showTranslation={false}`.
  - "Your response" label, then a textarea styled like `WritingForm`'s.
  - Footer: `<words> words · aim for <min>–<max>` and `Saved`.
  - Previous / Next with `n / 3`.
  - Drafts are saved to `localStorage` under `draftKey(useAccountId(), attemptId)` on every change and every timer tick, and restored on mount before the timer starts, as `exam-runner.tsx` does.
  - At 0:00, hand in without asking. After a successful `handInWritingExam`, clear the drafts.
- [ ] **Step 6:** Result page `/practice/exams/<attemptId>`:
  - Call `tcfPracticePageGate()`, then `getWritingExamResult`; `notFound()` when null.
  - Header card (same frame as `ScoreHeader`): `Result · <formatMonth> · Set n`, a big `<score> / 20`, an `NCLC n` chip (`Below NCLC 4` when null), the reason, and `SCORE_LABEL` in muted text.
  - States:
    - `grading`/`scoring`: "Grading your three tasks…" with `ResultPoller`.
    - `failed`: "Not graded yet" plus `RetryGradingButton`.
    - Guest (`done` with a null score and `members_only` submissions): `MembersOnlyNote feature="ai"`.
  - Then three task cards: `Tâche n · <words> words`, the four review lines, and `View feedback →`. Empty slots show `Not answered`.
- [ ] **Step 7:** Run `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 8: Commit**

```bash
git add src/lib/tcf-writing/drafts.ts src/lib/tcf-writing/drafts.test.ts src/app/tcf "src/app/(main)/practice/exams" src/lib/access/guard-coverage.test.ts
git commit -m "feat(tcf-writing): take a timed mock exam and see its score"
```

### Task 13: End-to-end run on real data

**Files:** none, unless a fix is needed (then commit it as `fix(tcf-writing): …`).

- [ ] **Step 1:** Ask the user which account to test with. These runs add real submissions and errors to that account's archive in production.
- [ ] **Step 2: Member, mock exam.**
  - Start a set, write three short texts, and reload mid-exam: drafts and time are restored.
  - Hand in. The result page goes from "Grading…" to a score, an NCLC level and the label.
  - Read `rate_limits.count` for `app:ai:generate:<userId>` before and after. Expected delta: exactly 4. Paste both numbers.
- [ ] **Step 3: Member, empty task.** Hand in a set with Tâche 2 empty. Expected: "Not answered", a delta of 3, and a score.
- [ ] **Step 4: Member, low budget.** This edits production, so ask the user first. Note this user's `rate_limits` count, set it to `AI_DAILY_LIMITS.generate - 2`, hand in a set, then restore the noted count. Expected: attempt "Not graded yet", three texts saved, delta 0.
- [ ] **Step 5: Guest.** Create a guest.
  - Only 2 sets can be started, and the bank shows 6 tasks across the Tâches.
  - Opening `/tcf/writing/bank?q=<a member task id>` shows a free task, never the member text.
  - `startWritingExam(<member set>)` is refused.
  - Hand in a free set: no AI (delta 0) and the members-only note.
- [ ] **Step 6:** Check the NCLC table against IRCC's published equivalence, and report any difference.
- [ ] **Step 7:** Run `npm run typecheck && npm run lint && npm test` and paste the summary lines.
- [ ] **Step 8:** Run `git log --format=%B main..HEAD | grep -ci "co-authored\|generated with"` (expected `0`), and `git diff main --stat` to confirm no file under `data/` or `scripts/.tcf-cache/` is tracked.
