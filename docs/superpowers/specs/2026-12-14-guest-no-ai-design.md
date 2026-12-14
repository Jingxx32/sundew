# Guests use writing and speaking, without AI — design

Date: 2026-12-14. Status: approved approach (A), awaiting doc approval.

## Intent

Guests should be able to try the whole app, not bounce off locked pages. This round opens
**writing** and **speaking** to guests while keeping every AI (and paid speech) call
members-only, with a clear, consistent "this is an AI feature" note wherever an AI control is
disabled. Next round will give guests a small AI quota, so the "no AI for guests" decision must
live in one switch that can later become a limit.

## Goals

- Guests can write in sample writing tasks and submit; the text is saved, no AI feedback runs.
- Guests can open every speaking prompt, read a script, record each sentence and play it back.
- Every disabled AI control tells the guest why, in the app's existing wording and look.
- One switch (`ai`) decides whether a caller may run AI; server and UI both read it.

## Non-goals (this round)

- TCF: unchanged. The exam lists show every test with its question count; only the free sets
  G-1 and G-2 (listening and reading) open. Server-side scoping already refuses locked text and
  audio (see "TCF lock check" below).
- Quiz / cloze, adding own texts, notebook, tutor, look-up rules: unchanged.
- Guest AI quota: next round. Not built now, but nothing here should block it.

## Anti-goals

- A guest request must never reach a paid AI or speech API (Nebius, OpenAI, Azure).
- A guest action must not leave half-written rows behind (e.g. a submission stuck in
  `pending`, or `failed` because the AI call was refused late).
- No new UI vocabulary: no new colours, badges or lock styles.

## Approaches

- **A. One `ai` feature switch (chosen).** `writing` and `speaking` become guest-usable; a new
  `ai` key in `FEATURES` (guest: false) gates every AI control and AI action. `assertAiAllowed`
  keeps refusing guests as the last line of defence. Quota later = change the guest rule for
  `ai` plus a guest entry in `AI_DAILY_LIMITS`.
- B. Per-feature `"sample"` rules for writing and speaking (like look-up). Smaller diff, but
  "what counts as AI" stays scattered and the quota round must touch each feature again.
  Rejected for that reason.

## Design

### Access model

- `FEATURES.writing.guest = true`, `FEATURES.speaking.guest = true`.
- New `FEATURES.ai = { guest: false, label: "AI features", memberReason: <one line> }`.
  The reason says AI runs on paid services and guests can use everything else.
- `assertAiAllowed` checks `canUse(access, "ai")` instead of `access === "guest"` (same result
  today; becomes the quota hook later).
- Every server action or route whose purpose is an AI / speech call calls
  `requireFeature("ai")` **first**, before any write:
  - writing: `generateWritingTask`, `practiceFromPattern`, `quickWrite`,
    `writeFromTcfPassage`, `regenerateFeedback`
  - speaking: `generateScript`, `startScriptSession`, `finishScriptSession` (sessions exist
    only to hold scores), `/api/speaking/assess`, `/api/speaking/follow-ups/*`,
    `/api/speaking/sessions/*/turns`, every export of `speaking-simulation.ts`, and the
    Task 2 page gate
- `guard-coverage.test.ts` is updated to the new mapping (speaking AI exports → `ai`).

### Writing (guest)

- The writing box is enabled. Submit is enabled; its label stays "Submit for Feedback" for
  members and reads "Save my writing" for guests.
- `createSubmission` for a guest saves the submission with `feedbackStatus: "members_only"`
  (text column, no migration) and does not schedule the AI call.
- The feedback page, for `members_only`, shows the saved text and one card in place of the
  feedback: Sparkles icon, "AI feedback is a member feature", one line that the writing is
  saved, a link to the sample workspace's own AI feedback, and the "Have a code?" link.
- AI buttons (Generate Writing Task, Quick write, practice from pattern) stay visible but
  disabled, with the `ai` members-only note — the current pattern.
- Progress / Today / errors views must tolerate submissions with no feedback (word count only).

### Speaking (guest)

- `/speaking`, the prompt list and the script page open for guests (drop `pageGate("speaking")`
  where it now only guarded guests; session and feedback pages keep working for members).
- **Scripts:** at guest creation, copy the sample author's speaking scripts into the guest
  account, from the database, the way sample notebook cards are copied
  (`src/lib/sample-workspace/notebook.ts` pattern). Fixtures stay free of `speaking_` tables.
  The sample author needs a few scripts authored first (Nebius, no cost confirmation needed).
- **Write your own script** (non-AI, for everyone): a prompt without a script offers
  "Write my own" next to the disabled "Generate script". Guests can also edit copied scripts
  (`updateScript` is already non-AI).
- **Recording:** guests record each sentence in the browser and play it back. Nothing is
  uploaded and no session row is created. Where a member sees scores, a guest sees a play-back
  control and, once per page, the `ai` note: pronunciation scoring is an AI feature for
  members.
- Task 2 simulation stays members-only (fully AI).

### UI language (match what exists)

- AI actions keep the `Sparkles` icon; disabled-for-guests AI controls keep the existing
  `MembersOnlyNote` look (`LockKeyhole`, "Members only — <reason> Have a code?").
- `MembersOnlyNote feature="ai"` is the single wording for every AI lock in writing and
  speaking; the old `writing` / `speaking` reasons are retired.
- English UI copy, as elsewhere in the app.

### Docs

- `docs/operations/guest-access.md` and the "Access levels" section of `CLAUDE.md`: the `ai`
  switch, guest writing/speaking behaviour, sample speaking scripts.

## Verification (real run, not just typecheck)

On localhost, signed in as a fresh guest:

1. Writing: submit a sample task → saved with `members_only`, no AI request logged, feedback
   page shows the member card. Count submissions created / AI calls made.
2. Speaking: open three prompts, record and play back a sentence; no upload request.
3. Script probe: with the guest cookie, call each AI action / route listed above → every one
   refused (`FEATURE_LOCKED`), and no row written.
4. TCF lock check: with the guest cookie, request a member-set question and a member-set audio
   path through the actions and `/api/media-url` → all refused; G-1/G-2 still served.
5. `npm run typecheck && npm run lint && npm test`, `npm run sample:check`.

## Left to the builder

- Exact copy for the `ai` reason and the feedback-page card (short, plain, consistent).
- Where "Write my own" sits on the script page.
- How the Today / readiness cards present writing and speaking to guests now that both open.
