# Top navigation and TCF-first information architecture — design

Date: 2026-11-28 · Status: draft for approval · Project 1 of 3

Projects 2 (one dictionary: look-up + gap marking + conjugation table) and 3 (drill-page
details: question grid, French/English toggle, word-level audio alignment) follow later
and are out of scope here.

## Intent

Sundew's daily user is its author, preparing for TCF Canada: every day she drills listening
and reading questions, reads the explanation line by line, marks words and points into the
notebook, and reviews what is due. The current information architecture predates that
habit. It mixes two organising ideas: a skills axis (Training → Listening / Speaking /
Reading / Writing) and an exam axis (TCF Canada as its own section). The result is cross-
linking: Training → Listening lands on `/tcf` and lights up "TCF Canada"; the TCF page links
to `/speaking/task-2` and lights up "Training"; Review links out to `/tcf/review` and to
`/progress`. Today, Training and Review are mostly link hubs; the work happens elsewhere,
and the most-used section (TCF) sits under "Workspace" next to Settings.

This project replaces the left sidebar with a top navigation whose primary items are the
four parts of the TCF, makes each skill page the place where that skill's practice and
review live, and gathers review into one page.

The secondary audience is recruiters, who enter as one-click guests and must see the depth
of the product (explanations especially) within a minute.

Reference: bontcf.com's structure (four skills as primary nav; tools and account on the
right; each skill page holding practice, mocks, flashcards, mistakes, notes; one flashcard
page with skill tabs). Sundew borrows the structure only — not its visuals, copy or
branding — and keeps its own design tokens.

## Goals

- Primary nav = `Listening  Reading  Writing  Speaking`, one click from anywhere.
- A daily path with no detours: dashboard → skill page → drill → review.
- Each Listening / Reading page shows that skill's due review, level drills, mock exams and
  notebook in one place.
- One review page with `Listening / Reading / Vocabulary` tabs.
- Guests see the same structure, with sets 1 and 2 of each TCF skill unlocked.
- All interface text in English.

## Non-goals

- Changing the "Today" recommendation card's logic or scope. The author will redesign it
  later; this project only re-places it.
- The dictionary, conjugation table, question grid, transcript toggle, audio alignment
  (projects 2 and 3).
- New TCF writing/speaking task types (Tâche 1–3). The author will supply question banks later.
- Unfreezing unified review state. `review_*` / `practice_*` tables and
  `src/lib/review/service.ts`, `src/lib/practice/service.ts` stay untouched; the new
  review page only composes the existing queues (notebook Leitner, TCF retry queue,
  vocabulary gaps), as the notebook itself did during the freeze.

## Anti-goals (a failure even if it works)

- Placeholder "coming soon" cards. Pages show only what exists.
- Any Chinese text in the UI.
- A second navigation for guests.
- Anonymous paid-AI calls (roadmap requirement for the public demo).
- Copying BonTCF's look.

## Constraints

- Next.js in this repo has breaking changes vs. common knowledge: read
  `node_modules/next/dist/docs/` before writing routing/redirect code.
- Every TCF server entry point is gated today (`requireFeature("tcf")` / `pageGate("tcf")` /
  `canUse(..., "tcf")`: ~19 in `src/lib/actions/tcf.ts`, 9 in `tcf-notebook.ts`, plus
  pages, `api/tcf/tutor`, `api/tcf/notebook-review`, `api/media-url`, `vocab-gaps.ts`,
  `today.ts`, `review.ts`, `readiness.ts`, `tasks.ts`). `guard-coverage.test.ts` checks
  coverage. Opening sets 1–2 to guests must be enforced server-side at each of these, not in
  the UI.
- Guests are anonymous accounts deleted after 7 days; their attempts are cleaned up by
  `owned-tables.ts` automatically.
- UI conventions in CLAUDE.md (tokens, `font-display` titles, pill actions, rectangular
  content) apply.
- Verification: `npm run typecheck && npm run lint && npm test`, plus exercising the pages
  in the browser as admin, member and guest, desktop and mobile widths.

## Approaches considered

1. **Navigation-only change** — move TCF to the top of the existing sidebar, demote Training.
   Cheap, but keeps the link hubs and the split review. Rejected: treats the symptom.
2. **TCF-first restructure with top navigation (chosen).** Four skill tabs, per-skill pages
   that hold practice and review entry points, one review page, secondary items in two
   menus. Several days of work; matches the daily path.
3. **Two shells: TCF-first for the author, full skill grid for guests.** Two navs to
   maintain; guests would not see the TCF depth. Rejected.

Within 2, the author chose: top navigation instead of a sidebar (from the BonTCF
reference); four tabs kept even though Writing/Speaking are thin today; no dashboard tab
(the logo is the way home); review entry on each skill page rather than as a nav item;
English-only UI including the TCF pages; guests unlocked on set 1 **now**, while set 1
may still be original exam material (the author will replace it later). *2026-11-29:* widened
to sets 1 and 2, the free sets; sets 3 onward will be replaced with new material.

## Design

### Shell

- Desktop header: logo (→ dashboard) · `Listening  Reading  Writing  Speaking` · right side
  `Tools ▾` `Me ▾`. Active tab follows the current route (each tab owns its routes; see
  Routes).
- `Tools ▾`: Vocabulary (word list + Leitner review), Conjugation, Quiz & cloze, Library.
- `Me ▾`: Progress, Settings, Account, Invites (admin only), Sign out. The account email /
  "Guest · expires …" line moves into this menu's header.
- Mobile: row 1 = logo + ☰; row 2 = the four skill tabs, always visible. ☰ opens Tools and
  Me groups. The bottom tab bar is removed.
- The left sidebar (`src/components/sidebar.tsx`) and `SECONDARY_NAVIGATION` grouping are
  retired; `src/lib/navigation.ts` is rewritten around the new items.
- Guest bar and impersonation banner keep working under the new header.
- Drill, exam and review-runner pages keep a focused layout (no full nav, a back link to
  their skill page), as the current `src/app/tcf/layout.tsx` does with `TcfHeader`. The
  header's French strings ("Retour à Sundew", "Aller à l'exercice") become English.

### Dashboard (logo; replaces Today)

Top to bottom:
1. Greeting + exam countdown ("34 days to the TCF · Jan 1") from the existing
   `exam_date` setting (`getStudyGoal`); a link to set it when absent.
2. The existing Today recommendation card — **unchanged logic and scope**.
3. Review card: total due, split `Listening n · Reading n · Vocabulary n`, `Start →` opens
   the review page on the first tab that has items.
4. Four-skill summary row, each linking to its tab: Listening/Reading = answered / total ·
   accuracy; Writing = pieces submitted; Speaking = sessions.
5. "This week": TCF-related counts only (TCF answers, notebook cards added, days practised).

Removed from the dashboard: the four-skill card grid (duplicate of Training) and "Recent
focus areas" (moves to Writing).

### Listening / Reading pages

```
Listening                                         Compréhension orale
[ Resume · B2 · question 14 → ]            only if this skill has a last position
┌ Review · 12 due · 7 questions to retry · 5 notebook cards  [Start review →] ┐
Practice by level      A1 … C2 cards: answered/total, accuracy, n to retry
Mock exams             1 … N  (number + last exam score)
Notebook               18 cards from listening                 [Browse →]
```

- Reuses `getTcfLevelSummaries`, `listTcfSets`, `getTcfProgressOverview`,
  `getTcfReviewCount`, `getLastTcfPractice` (the latter must become per-skill).
- "Expression orale · Tâche 2" link leaves this page (moves to Speaking).
- All French UI strings on these pages become English ("Reprendre" → "Resume",
  "Centre de révision" → "Review", "Choisissez un niveau" → removed or "Practice by level",
  "Pas encore commencé" → "Not started", etc.). French remains only in content and in the
  official section names used as subtitles.

### Notebook browse page (new)

The only new page. Lists the user's notebook cards (`tcf_notes`) for one skill: front,
back, kind, box, due date, source question link; filter active / dismissed. Actions limited
to what already exists in `tcf-notebook.ts` (e.g. dismiss); no new editing features.
Skill is derived from `source_locator` / `source_question_id`; cards with no source
appear under both skills' "Unsorted" group (builder may choose a better home).

### Review page

```
Review                [ Listening · 9 ] [ Reading · 5 ] [ Vocabulary · 3 ]
Listening
  Notebook cards       5 due                         [ Start → ]
  Questions to retry   4 (missed or marked unsure)   [ Start → ]
```

- Tabs are deep-linkable (`?skill=`) so each skill page's `Start review` lands on its tab.
- Notebook cards: the existing notebook runner (`/review/session` components), filtered by
  skill. Retry: the existing `/tcf/review` queue (`getTcfReviewQueue({ skill })`).
  Vocabulary: the existing gap-card Leitner review. No new combined runner.
- The current Review page's "Review items" list (six source filters) and its link to
  "Writing errors" are removed.

### Writing page

Write your own (existing Practice flow) → sample feedback → recent feedback history →
"Recent focus areas" (moved from Today; its links keep pointing at
`/progress?category=…&subcategory=…`) → a link to the writing error archive. *Designer's
call:* the archive itself stays on `/progress`; Writing links to it rather than rebuilding
it. Existing behaviour, new home.

### Speaking page

Existing Task 2 practice and pronunciation lab, regrouped; nothing new.

### Guests

- Same shell, same four tabs.
- Listening / Reading: **sets 1 and 2 of each skill (`tcf_sets.test_number IN (1, 2)`) are
  unlocked**. Mock exams 1 and 2 open; other numbers show a lock and "Members only". Level
  drills draw only from sets 1–2's questions; level cards say e.g. "6 of 39 sample questions". Stored
  explanations are fully visible.
- Locked for guests (AI cost): tutor, notebook card drafting / AI review generation, and
  look-ups outside the sample workspace. Locked controls stay visible with a one-line
  reason (existing `memberReason` pattern), not hidden.
- **Sample notebook cards (author's choice).** Guests can never create a card (both
  creation paths go through the locked tutor), so every guest starts with a few seeded
  notebook cards tied to set 1–2 questions — roughly 3 per skill, covering more than one card
  kind. They appear on the skill pages, the notebook browse page and the review page, and
  guests can review them; grading uses the existing self-grading fallback because AI review
  generation stays locked. This requires extending sample-workspace seeding to `tcf_notes`
  (today `src/lib/sample-workspace/format.ts` rejects `tcf_*` tables) and keeping
  `npm run sample:check` passing.
  - *Designer's call:* the card content is authored once by the author account through the
    real tutor on set 1–2 questions, then exported into `src/lib/sample-workspace/fixtures/`.
    Cards bind to their question by `source_locator` (e.g. `CO-T1-Q5`), resolved to the
    current `source_question_id` at seed time, so a set 1–2 reimport needs a re-seed, not a
    rewrite. When set 1 or 2 is replaced, the cards must be re-authored for the new questions;
    seeding must skip (not fail on) a card whose locator no longer resolves.
- Gap marking and attempts on set 1–2 questions are allowed only if they make no AI call
  (builder verifies `markTcfVocabGap`).
- Writing: sample feedback visible; writing your own locked (as today). Speaking: page
  visible; practice locked (as today).
- Enforcement: a new guest rule for `tcf` meaning "sets 1–2 only", applied in every TCF
  entry point listed under Constraints, including `api/media-url` (only set 1–2 audio/images
  for guests). `guard-coverage.test.ts` extended accordingly.
- A switch (env var or constant) turns the set 1–2 guest unlock off without a code change.
  It ships **on**.
- `features.ts`'s "Exam content is available to members only" reason is reworded.
- Guest entry points follow the switch (*designer's call*, so the recruiter finds the
  free sets without hunting): the landing page's TCF card stops saying "Invite only"
  (`inGuestTour` in `src/app/_components/landing/content.ts` and its tests), and the guest
  "Start here" card on the dashboard (`today/_components/guest-start-here.tsx`) points
  first to Listening set 1 and drops the "TCF … previews" sentence. The recommendation
  card's logic stays unchanged (non-goal), so it will still not recommend TCF to guests.

### Routes

The builder names the routes; requirements:
- Each tab has a stable top-level URL (e.g. `/listening`, `/reading`, `/writing`,
  `/speaking`), and owns its sub-routes for active-tab highlighting.
- Old URLs redirect permanently to their new homes: `/training` → dashboard,
  `/tcf?skill=listening|reading` → the skill page, `/tcf` → Listening, `/practice` →
  Writing (if renamed), Review's old list → `/review`. Deep drill/exam/review URLs keep
  working.
- Logged-out visitors and the landing page are unchanged; `src/app/page.tsx` still sends
  members to the dashboard and keeps the landing page for guests.

## Left to the builder

- Route names, file moves, and whether drill/exam move out of `/tcf`.
- Header component structure, dropdown primitive (follow `src/components/ui/` patterns).
- Exact copy for English strings and locked-state reasons.
- How per-skill "last position" is stored or derived.
- Where source-less notebook cards are listed.
- The shape of the guest rule (`GuestRule` extension vs. a dedicated helper), as long as
  every server entry point enforces it.
