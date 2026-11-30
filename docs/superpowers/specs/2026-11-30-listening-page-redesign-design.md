# Listening / Reading redesign: home, question bank, mock exams

Date: 2026-11-30 · Status: approved in conversation, pending sign-off of this doc

## Why

The skill page (`/listening`, `/reading`) reads small: card metadata is 10–11px, body copy 14px,
and the layout is a long single column (resume bar → review → level grid → test grid → notebook).
The user wants the BonTCF listening page's structure — a few large cards with big numbers — kept
in Sundew's light theme and fonts.

## Goals

- Four cards, BonTCF-style bento, light theme:
  1. **Question bank · Train by level**: Quick start + the six levels.
  2. **Smart review**: entry only, "Coming soon".
  3. **Mock exams**: tests completed / total, last score.
  4. **Mistakes**: to fix + Review mode, mastered.
- Large type: page title 56px, card titles 24px, body 16px, headline numbers 56px. Nothing under 13px.
- A per-level **Reset** that clears that level's practice progress, behind a confirm dialog.

## Non-goals / anti-goals

- No dark theme, no font change: Geist stays for UI, Plus Jakarta Sans for the page `h1` (site rule).
- No real de-duplication of questions across tests. The old "repeats removed" wording is dropped.
- Smart review is not built; the card links nowhere and says "Coming soon".
- Do not touch the review or notebook pages beyond what is listed here.
- No English transcript translations yet (placeholder only), no server-side exam progress.

## Approaches considered

- **A · Bento (chosen):** row 1 = Question bank (2/3) + Smart review (1/3); row 2 = Mock exams + Mistakes (1/2 each). Closest to BonTCF, gives the bank the most room.
- B · Bank full-width, three equal cards below. Rejected by the user.
- Fonts compared: Plus Jakarta Sans, Manrope, DM Sans, Figtree, Geist. User kept Geist.
- Mistakes card: v1 (hero "To fix" tile + Mastered tile) chosen over v2 (per-level strip).

## The design

Mockup: `.superpowers/brainstorm/52615-1796014495/content/listening-layout-v2.html` (gitignored; Mistakes v1, minus "Most missed").

Page: `h1` "Listening" / "Reading" (56px), subtitle "Compréhension orale · {N} questions from A1 to C2".
Cards: white, `border-border`, radius 24px, header = title (24px/700) + round dark arrow button (44px) when the card links somewhere. No eyebrow labels, no taglines.

1. **Question bank · Train by level** (no header arrow)
   - Left panel (blue gradient from the level ink scale) with a white "Quick start" box: one-line hint +
     one primary pill. Label is "Continue {level}" when `getLastTcfPractice` returns a level, else "Start A1";
     links to `/tcf/drill?skill=…&level=…`. Replaces today's blue Resume bar.
   - Right: 3×2 level grid. Each cell: level code (28px/800), label, `answered / total`, progress bar, and a
     small "Reset" text button (hidden when nothing answered). Cell links to the drill for that level;
     empty levels are dimmed and not links. Guests keep the "N sample · M for members" hint.
2. **Smart review**: dashed striped placeholder, "Coming soon" chip, one sentence. Ghost arrow, not a link.
3. **Mock exams** (arrow → new `/{skill}/exams`): two grey tiles — "Tests completed" `X / total`
   (X = sets with at least one finished whole-exam run; sub-line "2 free · 11 member") and "Last score"
   `score / total` with "Test {label} · {date}", or "—" / "No full test finished yet".
4. **Mistakes** (arrow → `/tcf/review?skill=…`): left red-soft tile "To fix" big number (= current
   retry count) + dark pill "Review mode" → `/review?skill=…` (existing session; also serves due notebook
   cards). Right tile "Mastered" big green number, same height.

### Question bank practice (`/tcf/drill?skill=…&level=…`)

Mockups: `question-bank-v2.html`, `transcript-states.html` (same brainstorm folder).

- **Workspace shell** (shared with the exam page): white left sidebar 320px + main column, full height.
- **Sidebar**: "← Listening", title "Question bank", "A1 · Beginner"; A1–C2 level tabs (switch level in
  place); two tiles "Not done" / "Done" (40px numbers); **every question of the level** as a 6-column grid
  of numbered squares (correct = green, to retry = red, current = blue outline), scrolling inside the sidebar
  when long (B2 has 130); legend underneath.
- **Rounds are removed** (the 10 / 20 / To retry / All selector and `round` / `run` params). The page opens
  on the first not-done question, or `?q=` when given. To-retry work goes through Mistakes → Review mode.
- **Main column**: question number 40px + level badge + "Test 1 · Q3 · status"; "Show answer" stays;
  prompt 22px; then the **Transcript panel** (listening only), then picture, audio player (52px play
  button), "I'm not sure", options at 18px with round letter, Previous / Check answer. After answering,
  the existing verdict, explanation and tutor dock stay as they are, restyled to the new scale.
- **Transcript panel**: tabs Français / English, "Always show" switch (persisted per user in
  `user_settings`), "Hide". Starts blurred with a centred "Show transcript" button unless Always show is on.
  French shows the stored `transcript` as is. **English is not built yet**: the tab carries a "Soon" chip
  and shows the coming-soon empty state. (A later batch will translate transcripts; out of scope here.)
- **Empty states** — one pattern: tinted icon tile + bold line + one sentence.
  Amber = coming soon, grey = none, red = failed + "Try again".
  - English: "English translation coming soon" + "Show French".
  - No stored transcript (39 listening questions): "No transcript for this question", no blur, no reveal button.
  - Audio failed to load: replaces the player, "Try again"; the question stays answerable.
- Reading keeps its passage in the main column; the transcript panel is not shown there.

### Mock exam list (new `/{skill}/exams`)

Mockup: `mock-exams-v2.html`, screen 1.

- Header: "← Listening", `h1` "Mock exams" (no subtitle line); right: tiles "Completed X / N" and "Best score".
- Filter pills: All / In progress / Not started / Completed, with counts.
- Two groups — "Free tests" (G-x) and "Member tests" — each a white card with "Completed a / b" and one row
  per test: name + "39 questions"; status (Not started / progress bar "n / 39 answered" / "Score s / t · date");
  a note column (runs, saved date); action pill Start / Continue / Retake. Locked tests for guests: lock, no action.
- "In progress" comes from the exam save in this browser (`progressKey` in local storage), read client-side;
  it does not follow the user across devices. No schema change.

### Taking a mock exam (`/tcf/exam?skill=…&test=…`)

Mockup: `mock-exams-v2.html`, screen 2.

- Same shell. Sidebar: "← Mock exams", "Test G-2", "Compréhension orale · exam mode"; **timer tile**
  "Time left mm:ss" with Pause; tiles "Answered n / 39" and "Left"; question numbers 1–39 grouped under
  level badges (every number shown); no legend; "Finish and see score" at the bottom.
- **Timer**: counts down from 35 min (listening) / 60 min (reading, the real TCF length — builder's call to
  confirm with the user if in doubt); Pause stops it; remaining time is saved with the in-browser exam
  progress; at 0 the exam is submitted automatically with the answers given.
- No transcript during the exam; the results view shows each question's transcript and explanation.

**Notebook**: the home card is removed; add a "Notebook" link on the `/tcf/review` page header to
`/{skill}/notebook`. The notebook page itself is unchanged.

## Data

- **Mastered** = questions of this skill whose learning summary is `stable` (3 consecutive confident
  correct) and that were once missed (`correctCount < attemptCount` or `uncertainCount > 0`). Derived from
  existing attempts; no schema change.
- **Tests completed / last score**: from `tcf_attempts` (whole exams), already joined in
  `getTcfProgressOverview` (`bySet[…].lastExam`).
- **Reset(level)**: new server action. Deletes the caller's `tcf_question_attempts` for questions of that
  skill + level (all modes). Keeps `tcf_attempts` exam totals, notebook cards, tutor messages and vocabulary.
  Must use `requireTcfPractice` and only touch the caller's rows; a guest's reset is limited to their own
  rows like any other user. Confirm dialog (existing `ui/dialog.tsx`) states the level, the number of answers
  deleted, that mistakes and mastered for that level go back to zero, and that it cannot be undone.
  `revalidatePath` the skill page.

## Reading

Reading gets the same design everywhere above: the four-card home at `/reading`, the
question-bank shell at `/tcf/drill?skill=reading…`, `/reading/exams`, and the exam shell with a
60-minute timer. Differences only:

- The home subtitle reads "Compréhension écrite · {N} questions from A1 to C2".
- The practice and exam main column shows the passage (existing `reading-passage.tsx`, `.reading-prose`)
  between the prompt and the options, at the new type scale. No transcript panel, no audio.
- "Write about this text" stays under the options for members.

## Verification

Minimal by request: `npm run typecheck`, `npm run lint` and the existing `npm test` must pass, plus one
look at each changed page on :3000. **No new automated tests** and no UI tests. The user verifies
behaviour by hand.

## Builder's calls

- Exact gradient colours, spacing, and responsive stacking (single column under `md`).
- Whether the level cell and its Reset button are separated so Reset does not trigger the link (they must be).
- Mobile layout of the practice shell (sidebar stacked above the question, grid collapsible).
