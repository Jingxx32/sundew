# Vocabulary progress implementation plan

**Goal:** Show words learned, memory stages and exam coverage on `/vocabulary`, and a pack map on the level page.

**Architecture:** Pure rules in one file, one new read action, and small components next to the two pages. The connector's `loadDeckOverview` stays as it is.

**Tech stack:** Next.js server components, Drizzle, recharts (as on Progress), node:test.

**Spec:** `docs/superpowers/specs/2026-12-24-vocabulary-progress-design.md` (approved 2026-12-24)

## Global constraints

- No migration, no AI calls, no change to scheduling, the study page, lookups or Today.
- Stage names: "Just learned" (<7 days), "Settling" (7–20), "Mastered", "Already knew".
- The checkout is shared with another session: touch only the files below, commit nothing unasked.

## Review focus

- No words started: intro text, no chart. Words from one day only: number, no line.
- Words marked known in bulk: grey segment and coverage grow, number and line do not.
- A word rated late in the day and due 7 days later is "Settling", not "Just learned".
- Marking words in the list, and opening a pack from the "All words" view, both work from the map.
- 120 packs (B2) on a phone: squares wrap and stay tappable.

## Tasks

### 1. Rules: `src/lib/vocabulary/deck-progress.ts`, `deck-progress.test.ts`

- [x] Failing tests: stage limits (interval 6, 7, mastered; known with 1 and 2 ratings), interval of
      a word rated at 23:00 and due at the start of the 7th day, running total with empty days.
- [x] `intervalDays(lastReviewedAt: Date | null, dueAt: Date | null): number`
- [x] `wordStage(word: { status: VocabDeckStatus; reviewCount: number; intervalDays: number }): WordStage`
- [x] `countStages(words): StageCounts` (words with status null are skipped), `startedCount(stages): number`
- [x] `learnedByDay(startedAt: Date[], todayKey: string, timeZone: string): { dateKey: string; total: number }[]`,
      built on `countPracticeByDay`.

### 2. Reads: `src/lib/actions/vocab-decks.ts`

- [x] `getDeckProgress(): Promise<DeckProgress>` with `learned`, `lastWeek`, `days`, `stages`,
      `stagesByLevel`, `coverage` (0–1) and `today: DeckDay`.
- [x] `DeckWordRow` gains `reviewCount` and `intervalDays`, so the level page can restage words at once.

### 3. `/vocabulary`: `_components/deck-growth-card.tsx`, `learned-chart.tsx`, `stage-bar.tsx`, `deck-overview-grid.tsx`, `page.tsx`

- [x] `StageBar({ stages, total? })` and `StageLegend({ stages, hideEmpty? })`, shared by every place below.
- [x] Growth card replaces the banner; the button reads "Review 14 in A1".
- [x] Level cards: stage bar and "x / total started".

### 4. Level page: `decks/[level]/_components/word-map.tsx`, `level-deck-browser.tsx`, `page.tsx`

- [x] Map and stage bar above the tabs, inside `LevelDeckBrowser`, fed by its live word list.
- [x] One tab stop, arrow keys move, Enter or click opens the pack and scrolls to it.
- [x] Pack rows say "x/20 started", like the map.

### 5. Check

- [x] Typecheck, lint, `npm test`; both pages in the browser with real data, phone width included.
