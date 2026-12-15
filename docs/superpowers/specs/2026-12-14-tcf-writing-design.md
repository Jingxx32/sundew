# TCF writing: mock exams, task bank and exam-style scoring — design

Date: 2026-12-14. Status: approach 1 chosen. Decided with the user: exam-style score, two free
sets for guests, no guest sample exam this round. Awaiting doc approval.

## Intent

The learner is preparing for TCF Canada Expression écrite. Today the Writing page only offers
AI-generated prompts (Quick write, Write from your reading). This adds the real past exam
writing tasks, kept locally as **357 deduplicated sets (813 unique tasks: Tâche 1 260,
Tâche 2 261, Tâche 3 292)**, in three ways:

1. **Mock exams, set by set**: all three tasks under one 60-minute timer, like the real exam.
2. **Task bank, one Tâche at a time**: each Tâche practised on its own from a deduplicated bank.
3. **Free writing**: Quick write and Write from your reading, unchanged.

The result must say how an examiner would see the text, not only list errors. Today's feedback
never checks whether the task itself was answered; examiners check that first.

## Goals

- Mock exam: one 60-minute timer, three tasks, handed in together. The result gives a short
  review of each task, a score out of 20 and the matching NCLC level.
- Task bank per Tâche, deduplicated and newest first. Each task shows the month it was last
  seen and how many times it appeared. An English translation is available on request.
- Every TCF submission goes through the existing feedback pipeline, so its errors reach the
  error archive, Recent feedback and Recent focus areas with no extra work.
- Every TCF submission also gets an exam-style review on four criteria.
- Guests get two fixed free sets. They can write and save, but get no AI.
- New months can be added later without losing anyone's progress.

## Non-goals (this round)

- No change to Quick write, Write from your reading, or the existing feedback flow for them.
- No claim of an official score. The score is labelled as an AI estimate.
- No word look-up, tutor or written explanations on writing tasks.
- No change to Reading/Listening TCF tables or pages.
- Nothing from the frozen review state (`review_*`, `practice_*`).
- No graded sample mock exam for guests. Guests therefore never see the score page this round;
  this was decided with the user. A later round could copy one graded attempt from the sample
  author's account at guest creation, the way speaking scripts are copied, which keeps exam text
  out of git.

## Anti-goals

- **No exam text in git, and no source names in tracked files.** The repository is public. The
  question data stays in `data/tcf-writing/` and the fetch/merge scripts in
  `scripts/.tcf-cache/`, both gitignored. Tracked code reads the local file and never embeds
  prompts. This doc quotes none.
- **A re-import must never delete or rewrite a user's attempts, submissions or errors.**
- A guest request must never reach Nebius or OpenAI.
- No new UI vocabulary. Pages reuse the existing cards, sidebars and exam shell (see Pages).

## Constraints

- Next.js in this repo has breaking changes (AGENTS.md). Read `node_modules/next/dist/docs/`
  before writing route code.
- AI: chat goes through `getChatAI("generate")`. Members get 30 `generate` calls a day
  (`AI_DAILY_LIMITS`), and admins are unlimited. **A mock exam must cost at most 4 calls:** one
  feedback call per task plus one set-score call.
- Vercel Hobby caps a function at 300 s. Grading runs in the background the way feedback does
  today (`feedbackStatus` pending → ready/failed), not inside the hand-in request.
- New tables use a `uuid` PK with `defaultRandom()` and `timestamp(..., { withTimezone: true })`.
  A table with `user_id` is picked up by `owned-tables.ts` automatically.
- Guest rules live in `src/lib/access/features.ts`, plus `GUEST_TCF_SAMPLE_ENABLED`
  (`tcf-scope.ts`).
- Tests: only the essential ones (no UI or navigation tests). Keep the existing tests passing,
  including the ones that list AI actions calling `assertAiBudget` and the owned-tables check.

## Approaches

1. **Separate question tables; answers go through today's writing flow (chosen).** New shared
   tables hold the sets and the unique tasks. Starting a task creates the user's own
   `writing_tasks` row linked to the shared task. The submission, feedback page, error archive,
   Recent feedback and focus areas then all work unchanged; the exam review and set score sit
   beside them. A mock exam run is recorded in its own table. Re-imports add or update rows
   without touching user data.
2. **Put writing into `tcf_sets` / `tcf_questions`.** Rejected. Those tables and the drill and
   exam pages are built around four options and an answer key, which writing doesn't have. Their
   re-import also deletes and reinserts questions, which would make monthly additions risky.
3. **A fully separate writing system with its own submissions, feedback and feedback page.**
   Rejected. Exam errors would not reach the error archive and focus areas without a second
   pipeline, and there would be two feedback pages to maintain. That works against the app's
   core loop.

## Design

### Data source and import

- Input: `data/tcf-writing/sets.json`. It is produced by the local, gitignored fetch and merge
  scripts in `scripts/.tcf-cache/`. Each set has its months seen and three tasks with French
  text and an optional English translation. Tâche 3 has a title, Document 1 and Document 2.
  **102 of 357 sets have no English translation.**
- The merge script (gitignored, a one-off rule) is extended to also emit **task-level records**
  with: Tâche number, French text (Tâche 3: title + two documents), English when present, the
  list of months the task was seen, and each set's three task keys. Today's `sets.json` has
  months per set only, not per task.
- A tracked import script (e.g. `npm run tcf:writing-import`) reads that file. It defaults to
  the path above and takes a flag to override it. It:
  - **matches each incoming task against existing rows using the merge's similarity rule**
    (word-trigram containment ≥ 0.6, same Tâche) and reuses the matched row. Only unmatched tasks
    become new rows, so IDs and user history survive re-clustering.
  - updates `last_seen`, `times_seen` and the months list on matched rows, and never deletes a
    row.
  - identifies a set by its three task IDs (unique), and adds a set only when that triple is new.
  - generates missing English translations with Nebius. This is cheap: roughly 100 sets × 3 short
    texts, and the user has cleared Nebius spend. Tâche 3 translations keep the title / Document
    1 / Document 2 split.
  - prints counts: tasks new / updated / unchanged, sets new / unchanged, translations made /
    failed.

### Tables (names indicative)

- `tcf_writing_tasks`: shared, one row per unique task.
  - `id`; `tache` (1, 2 or 3); `prompt_fr`.
  - Tâche 3 only: `title`, `document1`, `document2`.
  - `translation_en` (jsonb; same parts as the French).
  - `last_seen` (month); `times_seen`; `months_seen` (jsonb string[]).
  - `min_words` / `max_words`, from the Tâche: 60–120, 120–150, 120–180.
- `tcf_writing_sets`: shared.
  - `id`; `task1_id` / `task2_id` / `task3_id`, unique together.
  - `month`: the latest month seen, used for grouping.
  - `number`: display number within the month, kept stable once given.
  - `free` (boolean).
- `tcf_writing_attempts`: one row per mock exam run, per user.
  - `id`; `user_id`; `set_id` (set null on delete).
  - `status`: `in_progress` → `grading` → `done`, or `failed`.
  - `started_at`, `finished_at`.
  - `submission1_id` … `submission3_id` (set null on delete).
  - `score` (0–20, nullable), `nclc` (nullable), `score_reason` (nullable).
- `writing_tasks`: add a nullable `tcf_writing_task_id` (set null on delete).
  - Rows are find-or-create per user and TCF task, so repeat attempts group together.
  - `prompt_en` holds the French prompt. For Tâche 3 it holds the title plus the fixed
    instruction line, so existing lists read sensibly.
  - `target_words` / `target_grammar` stay empty arrays.
  - `min_word_count` / `max_word_count` come from the Tâche.
- `submissions`: add a nullable `exam_review` (jsonb). Feedback for non-TCF tasks is unchanged.

"Done" for a task means the user has at least one submission for it, from the bank or from an
exam. "Completed" for a set means a finished attempt.

Attempt lifecycle:

- The attempt row is created when the exam starts. That is what makes the list show the set as
  "In progress".
- Hand-in creates the three submissions and sets `grading`.
- A set can be sat again as a new attempt. The list shows the latest attempt's status, and Best
  result takes the highest score.
- Several sets can be in progress at once, one attempt each.

### Scoring

- **Per task: four criteria, in the same feedback call.** For a TCF task the feedback prompt
  also asks for `exam_review`. Each criterion gets one English sentence plus a 0–5 rating; the
  rating is used for the set score and isn't shown prominently. The criteria are:
  - Task completion: did it do everything the prompt asks? For Tâche 3, a summary of both
    documents (40–60 words) followed by an opinion (80–120 words).
  - Organisation and coherence.
  - Vocabulary range.
  - Grammar accuracy.

  The app counts words itself (the same counter as `WritingForm`) and passes the count in.
  This costs no extra AI call.
- **Per set: one call after all three tasks are graded.** It is given the three prompts, texts
  and reviews, and returns an integer score from 0 to 20 and one sentence of reasoning. The app
  maps the score to NCLC as follows. **The builder checks this table against IRCC's published
  equivalence before shipping.**

  | Score (0–20) | NCLC |
  |---|---|
  | 16–20 | 10 |
  | 14–15 | 9 |
  | 12–13 | 8 |
  | 10–11 | 7 |
  | 7–9 | 6 |
  | 6 | 5 |
  | 4–5 | 4 |
  | below 4 | below 4 |
- The score is shown as "Estimated by AI — not an official score".
- The task bank shows the four-criterion review on the feedback page, with no score out of 20.

### Pages

The approved sketches are kept locally in
`.superpowers/brainstorm/…/writing-overview-v2.html` (gitignored). Every page is English-only
and reuses the layout of an existing Reading page. All of them stay under the Writing tab: the
nav highlights Writing via `within("/practice")`. Choose routes accordingly, for example
`/practice/exams`, `/practice/exams/<set>`, `/practice/exams/result/<attempt>` and
`/practice/bank?tache=2&q=<task>`.

1. **Writing home (`/practice`)**, in the same order as the Reading page:
   - Top, full width: **Task practice · Train by task**.
     - Quick start: continue the last-practised Tâche at its next not-done task, newest first.
     - Three Tâche tiles. Each shows its type and word range, done / total with a progress bar,
       and a one-line hint.
   - Second row: a **Mock exams** card (sets completed / 357 with the newest month, last result)
     and the existing **Write your own · Prompted practice** card.
   - Third row: the existing **Recent feedback** and **Recent focus areas**.
2. **Mock exam list**, modelled on `/reading/exams`:
   - Breadcrumb back to Writing.
   - Stat boxes for Completed and Best result.
   - Filter chips: All, In progress, Not started, Completed.
   - Groups by month, newest first. Each row reads "Set n · 3 tasks · 60 min" with a status (not
     started; n / 3 tasks written; completed with its NCLC) and a Start, Continue or View result
     button.
3. **Taking a mock exam**, modelled on the `/tcf/exam` shell. Reuse `exam-sidebar` and
   `practice-shell` where they fit.
   - Sidebar:
     - The set name, e.g. "December 2026 · Set 1".
     - A 60:00 timer with Pause, as in the Reading exam.
     - Three task rows with live word counts and a ✓ when the count is in range.
     - A "Finish and get feedback" button.
   - Main area:
     - A task header and the prompt. Tâche 3 shows the title, the instruction, and the two
       documents side by side.
     - A response textarea with a word count against the target.
     - Previous and Next buttons.
   - No translation and no look-up during the exam.
   - Drafts and remaining time are kept in `localStorage` per attempt, as the Reading exam does.
   - The exam is handed in automatically when time runs out. Finishing early asks for
     confirmation if any task is empty.
4. **Mock exam result.** This page was not sketched; model it on the Reading exam result.
   - It shows the score out of 20, the NCLC level and the one-line reason, or a "Grading…"
     state.
   - Three task rows follow, each with its four review lines and a "View feedback" link to the
     existing feedback page.
   - A retry action appears if any grading step failed.
5. **Task bank**, modelled on the `/tcf/drill` shell. Reuse `question-bank-sidebar` where it
   fits.
   - Sidebar:
     - Tâche 1 / 2 / 3 tabs.
     - Not done / Done counts.
     - A grid of every task in the Tâche, newest first (ties broken by times seen).
   - Main area:
     - Header: task number, Tâche chip, "Last seen <month> · appeared N×", and a Show translation
       button. The English translation is hidden by default.
     - The prompt, in reading prose.
     - A response textarea with a word count against the target, and **Submit for feedback**,
       which opens the existing feedback page.
     - Previous and Next buttons.
- **Feedback page for a TCF task**:
  - Its task card shows "TCF · Tâche n" and the French prompt. For Tâche 3 it shows the title
    and both documents, in place of today's "Original document removed" panel.
  - It adds an **Exam review** section with the four lines.

### Guests

- Two fixed sets are marked `free`. Pick two complete sets from different months that have an
  English translation for all three tasks. Once chosen, a re-import keeps the flag.
- The mock exam list shows every set, as the Reading list does, but guests can start only the
  free ones. In the task bank, guests see only the six tasks of the free sets. The server
  refuses locked task text the way the TCF lock check does.
- Guest submissions are saved with `feedbackStatus: "members_only"`. They get no exam review and
  no set score, and the result page shows the existing members-only note.
- `GUEST_TCF_SAMPLE_ENABLED="false"` also closes the free writing sets.

### AI budget and failures

- Every AI action calls `assertAiBudget` before writing anything; add the new ones to the
  test's list.
- Before a mock exam's grading starts, check that 4 `generate` calls remain. If they don't, save
  the three texts, leave the attempt unscored, and offer grading later.
- Hand-in runs the three feedback calls **in parallel** inside one background job
  (`after()`), then the set score. Every `after()` callback shares the request's invocation
  anyway. In parallel, the job takes about one call's time plus the score, well under 300 s,
  and only one place triggers scoring. A conditional status update claims scoring, so a retry
  running at the same time can't score twice.
- A task's feedback can fail on its own (`failed`). The set score runs only once all three are
  `ready`, and the result page offers a retry.

## Calls made without the user (check these)

- Pause is allowed in the mock exam, mirroring the Reading exam.
- The exam is handed in automatically at 0:00.
- Drafts live in browser storage, not on the server.
- Sets are grouped by the latest month they were seen.
- The four-criterion review rides on the existing feedback call. A mock exam costs 4 AI calls,
  out of 30 a day.
- NCLC comes from the table above, pending a check against IRCC.
- Missing English translations are generated with Nebius at import.
- Tracked files name no sources and quote no exam text.
- Which two sets are free follows the rule above, and is fixed once chosen.
- There is no look-up this round, and translation appears only in the task bank, never in the
  exam.

## Left to the builder

- Exact table, column and route names; which existing components to reuse or extract.
- Mobile layouts, following the existing drill and exam pages.
- The `level` passed to `generateFeedback` for TCF tasks. Today it defaults to the task's
  difficulty or B1.
- Prompt wording for the exam review and the set score, within the rules above.
