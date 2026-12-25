# Saved Words in the Vocabulary Connector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Claude's word lessons also teach the words and expressions saved to the notebook, 10 a day on top of the new deck words.

**Architecture:** The pure day and lesson rules get a third kind of word, `saved`. A new server-only module reads saved cards and grades them through the schedule each one already has. The connector joins both; the site's pages do not change.

**Tech Stack:** Next.js App Router, `@modelcontextprotocol/sdk` 1.x, Drizzle on Postgres, `node:test` through `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-saved-words-connector-design.md`

## Global Constraints

- 10 saved words a day, fixed. The limit for everything together stays at the user's setting (80).
- No AI call, no migration, no page change, no new setting.
- Order of the day's places: new, saved, due. Saved words: newest first, any level.
- Ratings on Leitner cards: `again` is a miss; `hard`, `good`, `easy` are a pass; `known` ends the reviews.
- Never export a function that takes a `userId` from a `"use server"` file.
- `DATABASE_URL` is production. The one test write (Task 3) waits for the user's OK.
- Exam sentences never go into tracked files. Examples in tests are invented.
- Only the tests named here. No UI tests.
- Commit only when the user asks, with plain conventional messages and no Claude trailers.

## Decisions the spec left open

- **Which schedule a card outside the decks uses:** its linked gap if it has one, else the card itself.
- **A card is open** when it is an active vocabulary card with a lemma, and its gap, if any, is active. A word the user dismissed or mastered in the site's word review is not offered as saved; if it is in a deck, it is an ordinary deck word again.
- **Amounts asked for in the chat:** naming `newWords` or `savedWords` sets the other to 0, so "only review" stays only review.

## Changes while building

- Task 3, steps 6 and 7: the real tools ran in one transaction that is always rolled back, with more cases than the table. Nothing was written to production.
- After the final review, `lessonAmounts` became `planLesson(limits, day, asked)`: "no saved words" keeps the new ones, and "only review" gives the free places to due words. Review steps no longer show a saved word's sentence before the answer.

## Review Focus

1. **Claude repeats a save, or half of it failed:** no word moves two steps. Real run, Task 3.
2. **Deck ids, card ids, a made-up id and another user's card id in one save:** the valid ones are saved, the rest are named. Real run, Task 3.
3. **A word that is both saved and in a deck:** once per lesson, never as new and saved. Test in Task 1, real data in Task 2.
4. **A card without a dictionary entry, a sentence or an explanation:** still has a word and a meaning to teach. Real data in Task 2.
5. **"Only review", "10 more saved words":** exactly that, nothing added. Test in Task 1.

## Files

| File | Responsibility |
|---|---|
| Modify `src/lib/vocabulary/daily-plan.ts`, `daily-plan.test.ts` | Pure: places per day, lesson split, step order, asked amounts |
| Create `src/lib/vocabulary/saved-cards.ts`, `saved-cards.test.ts` | Pure: the card type, which cards wait and which are due |
| Create `src/lib/vocabulary/saved-words.ts` | Server-only: read, load and grade saved cards |
| Create `src/lib/tcf/notebook/grade.ts` | The write part of notebook grading, shared |
| Modify `src/lib/actions/tcf-notebook.ts` | `gradeNotebookCard` uses it |
| Modify `src/lib/vocabulary/gaps.ts` | New grading method `"chat"` |
| Modify `src/lib/vocabulary/deck-card.ts` | `buildWordContent`, for entries that are in no deck |
| Modify `src/lib/vocabulary/deck-service.ts` | Day counts, two new filters, a hook in the save |
| Modify `src/lib/vocabulary/connector/lesson.ts`, `server.ts` | The lesson and the tools |
| Modify `docs/operations/vocabulary-connector.md`, `CLAUDE.md` | The new rules |

---

### Task 1: Pure rules

**Files:** `daily-plan.ts`, `daily-plan.test.ts`, `saved-cards.ts`, `saved-cards.test.ts`.

**Interfaces, produces:**

```ts
// daily-plan.ts
export const SAVED_WORDS_PER_DAY = 10;
export type WordCounts = { newWords: number; savedWords: number; oldWords: number };
export function planDay(limits: DailyWordLimits, day: {
  newDone: number; savedDone: number; totalDone: number; newAvailable: number; savedAvailable: number; due: number;
}): WordCounts & { oldWordsLeftOver: number };
export function splitLesson(day: WordCounts): WordCounts;
export function lessonAmounts(day: WordCounts, asked: Partial<WordCounts>): WordCounts;
export function mixLesson<T>(newWords: T[], savedWords: T[], oldWords: T[]): LessonStep<T>[];

// saved-cards.ts
export type SavedCard = {
  cardId: string; gapId: string | null; deckEntryId: string | null; level: CefrLevel | null; entryId: string | null;
  lemma: string; title: string; explanation: string | null; metIn: string | null;
  /** Rated at least once in the schedule it uses. */
  started: boolean; dueAt: Date;
};
/** `cards` newest first. `waiting` keeps that order, one card per deck word; `due` holds cards in no deck, longest overdue first. */
export function sortSavedCards(cards: SavedCard[], now: Date): { waiting: SavedCard[]; due: SavedCard[] };
```

- [x] **Step 1: Branch.** New worktree and branch `feat/saved-words-connector`, from `origin/main` once it contains the speaking connector (`7fab216`), otherwise from `7fab216` and rebased after that merge. Move this plan and its spec there.
- [x] **Step 2: Write the failing tests.** Existing cases stay, with `savedDone: 0`, `savedAvailable: 0`, `savedWords: 0` or `[]` added and the same expected amounts. New ones:

```ts
test("saved words get their own places, after new words and before old ones", () => {
  const day = { newDone: 0, savedDone: 0, totalDone: 0, newAvailable: 1040, savedAvailable: 200 };
  assert.deepEqual(planDay(limits, { ...day, due: 15 }), { newWords: 10, savedWords: 10, oldWords: 15, oldWordsLeftOver: 0 });
  assert.deepEqual(planDay(limits, { ...day, due: 100 }), { newWords: 10, savedWords: 10, oldWords: 60, oldWordsLeftOver: 40 });
  assert.deepEqual(planDay(limits, { ...day, totalDone: 75, due: 30 }), { newWords: 5, savedWords: 0, oldWords: 0, oldWordsLeftOver: 30 });
  assert.deepEqual(planDay(limits, { ...day, newDone: 10, savedDone: 4, totalDone: 14, savedAvailable: 3, due: 0 }),
    { newWords: 0, savedWords: 3, oldWords: 0, oldWordsLeftOver: 0 });
});

test("a lesson shares its five words to learn between new and saved", () => {
  // the existing `lessons` helper, now with three amounts, sizes written new+saved+old
  assert.deepEqual(lessons(10, 10, 15), ["3+2+10", "2+3+5", "3+2+0", "2+3+0"]);
});

test("an amount asked for turns the other kind of new word off", () => {
  const day = { newWords: 10, savedWords: 10, oldWords: 15 };
  assert.deepEqual(lessonAmounts(day, {}), { newWords: 3, savedWords: 2, oldWords: 10 });
  assert.deepEqual(lessonAmounts(day, { newWords: 0 }), { newWords: 0, savedWords: 0, oldWords: 15 });
  assert.deepEqual(lessonAmounts(day, { savedWords: 12 }), { newWords: 0, savedWords: 12, oldWords: 3 });
  assert.deepEqual(lessonAmounts(day, { oldWords: 0 }), { newWords: 3, savedWords: 2, oldWords: 0 });
});

test("new and saved words take turns", () => {
  const order = mixLesson(["N1", "N2"], ["S1"], ["a", "b", "c"]).map((s) => `${s.activity}:${s.word}`).join(" ");
  assert.equal(order, "learn:N1 review:a learn:S1 review:b check:N1 learn:N2 review:c check:S1 check:N2");
});

// saved-cards.test.ts, with a small `card(overrides)` helper
test("a deck word saved twice waits once, and a started one is left to the deck", () => {
  const cards = [card({ cardId: "a", deckEntryId: "d1" }), card({ cardId: "b", deckEntryId: "d1" }), card({ cardId: "c", deckEntryId: "d2", started: true })];
  assert.deepEqual(sortSavedCards(cards, now).waiting.map((c) => c.cardId), ["a"]);
  assert.deepEqual(sortSavedCards(cards, now).due, []);
});

test("cards in no deck come due by themselves, longest overdue first", () => {
  const cards = [card({ cardId: "a", started: true, dueAt: yesterday }), card({ cardId: "b", started: true, dueAt: lastWeek }), card({ cardId: "c", started: true, dueAt: tomorrow }), card({ cardId: "d" })];
  const { waiting, due } = sortSavedCards(cards, now);
  assert.deepEqual([waiting.map((c) => c.cardId), due.map((c) => c.cardId)], [["d"], ["b", "a"]]);
});
```

- [x] **Step 3: Run them:** `npx tsx --test src/lib/vocabulary/daily-plan.test.ts src/lib/vocabulary/saved-cards.test.ts`. Expected: FAIL.
- [x] **Step 4: Implement.** In `splitLesson`, new and saved words together follow today's rule for new words (their share of 15, at least 1, at most `LESSON_NEW_WORDS`); of those, `Math.round(count * newWords / (newWords + savedWords))` are new and the rest saved. `mixLesson` alternates new and saved, starting with new, then places old words and checks as now.
- [x] **Step 5: Run the tests again.** Expected: all pass. (`lesson.ts` does not compile until Task 2.)

### Task 2: Reading saved words, and the lesson

**Files:** `saved-words.ts`, `deck-card.ts`, `deck-service.ts`, `connector/lesson.ts`, `connector/server.ts`.

**Interfaces, consumes:** everything Task 1 produces.

**Interfaces, produces:**

```ts
// deck-card.ts: the part of a study card that comes from the dictionary; buildStudyCard uses it
export type WordContent = Pick<DeckStudyCard, "lemma" | "pos" | "gender" | "ipa" | "primaryGloss" | "secondaryGlosses" | "examples" | "collocations" | "synonyms">;
export function buildWordContent(entry: Pick<typeof dictionaryEntries.$inferSelect, "lemma" | "pos" | "gender" | "ipa" | "senses" | "synonyms" | "aiExtras">): WordContent; // type-only schema import

// saved-words.ts (server-only)
export function listOpenSavedCards(userId: string): Promise<SavedCard[]>; // newest first
export function loadCardContents(cards: SavedCard[]): Promise<Map<string, WordContent>>; // by cardId; cards with no entry are absent

// deck-service.ts
export type DeckDay = { limits: DailyWordLimits; newDone: number; savedDone: number; totalDone: number };
// loadStudyCards params gain: deckEntryIds?: string[]; skipDeckEntryIds?: string[]

// connector/lesson.ts
export type LessonWord = { id: string; word: string; content: WordContent | null; card: SavedCard | null };
// Lesson: steps: LessonStep<LessonWord>[]; gains savedWaiting: number
```

- [x] **Step 1: `listOpenSavedCards`.** One query on `tcf_notes`, left-joined to the deck entry by `dictionary_entry_id`, the user's deck progress, and the gap. `started`: deck progress exists, or for a card in no deck `last_reviewed_at` of its gap (else of the card) is set. `dueAt` from the same row.
- [x] **Step 2: `loadDeckDay`.** A deck word with a vocabulary card that is not dismissed counts in `savedDone` instead of `newDone`. Cards in no deck, from `vocabulary_review_attempts` and `tcf_note_reviews`: rated since midnight adds to `totalDone`; first rating ever since midnight adds to `savedDone`.
- [x] **Step 3: `loadLesson`.** `newAvailable` is the level's `newCount` minus the waiting cards of that level; `due` is the level's due words plus the due cards. New words skip the deck ids of waiting cards. Saved words are the first `savedWords` of `waiting`, content from `loadStudyCards` (`deckEntryIds`) or `loadCardContents`. Old words: due cards first, then due deck words. Any lesson word that has an open card carries it.
- [x] **Step 4: `get_words`.** `savedWords` input: "Only when the user asks for an amount: this many saved words, even past the daily goal. 0 for none." A step for a word with a card adds `saved: true`, `metIn`, and `title` and `explanation` when the card has an explanation; without dictionary content it has only `id`, `word` and these, with `title` always present. `today` gains `savedDone`, `savedGoal`, `savedWaiting`. The empty note names `savedWords` too. `get_progress` returns the same `today`. Descriptions, exactly:

```text
(first sentence) Returns the next lesson from Sundew: new words of one level, words and expressions the user saved while doing TCF questions, and words due for review.

(after the activities) A step with saved: true is a word or expression the user saved. metIn is the sentence they met it in: show that sentence and teach the meaning the word has there. If the listed meanings do not fit the sentence, ignore them; ignore any stray page text in it. explanation is the note they saved: use it, do not read it out.

(amounts) ... leave newWords, savedWords and oldWords out unless the user asks for an amount.
```

- [x] **Step 5: Checks.** `npm run typecheck`, `npx eslint src`, `npm test` pass.
- [x] **Step 6: Real data, read only.** A throwaway `*.tmp.ts`, run with `NODE_OPTIONS=--conditions=react-server npx tsx`. Show the user the counts:

| Check | Expected |
|---|---|
| Open cards / waiting / due in no deck | Same as a fresh SQL count |
| Cards in no deck, all in `waiting` or `due` | All of them |
| Cards with neither dictionary content nor a title | 0 |
| Default lesson | 5 to learn, both kinds; no id twice; about 15 words |
| `newWords: 0` | Only review steps |
| `savedWords: 20` | 20 saved, newest first, no new deck word |

### Task 3: Saving

**Files:** `grade.ts`, `tcf-notebook.ts`, `gaps.ts`, `saved-words.ts`, `deck-service.ts`, `connector/server.ts`.

**Interfaces, produces:**

```ts
// tcf/notebook/grade.ts (server-only)
export function saveNoteReview(tx: Dbx, note: Pick<typeof tcfNotes.$inferSelect, "id" | "userId" | "box" | "dueAt">,
  review: { correct: boolean; keepBox: boolean; generated: TcfGeneratedReviewItem | null; chosen: number | null }, now: Date,
): Promise<{ box: number; status: "active" | "mastered"; dueAt: Date }>;

// saved-words.ts
export function rateSavedCards(userId: string, ratings: { cardId: string; rating: DeckCardRating }[]): Promise<{
  saved: { word: string; status: "learning" | "mastered" | "known"; intervalDays: number | null }[]; notDue: string[]; unknown: string[] }>;
export function gradeCardsOfDeckWords(tx: Dbx, userId: string, rated: { deckEntryId: string; rating: DeckCardRating }[]): Promise<void>;

// deck-service.ts: rateDeckWords options gain
onSaved?: (tx: Dbx, saved: { deckEntryId: string; rating: DeckCardRating }[]) => Promise<void>; // same transaction, only words that were written
```

- [x] **Step 1: Move without changing behaviour.** The update and insert at the end of `gradeNotebookCard` become `saveNoteReview`. `gradeGapInTransaction` accepts `"chat"`, which needs the gap to be active and due, as `"objective"` does.
- [x] **Step 2: One private `gradeCard(tx, userId, card, rating, now)`** used by both exports. It locks the row; not active or not due: no change (`known` needs only active). With a gap: `gradeGapInTransaction` with method `"chat"`, or status `mastered` for `known`. Without: `saveNoteReview` with `generated` and `chosen` null, or status `mastered`. `known` writes no attempt row.
- [x] **Step 3: `rateSavedCards`.** One transaction, cards in id order, first rating wins for a repeated id. Only this user's vocabulary cards; anything else is `unknown`. `intervalDays` is whole days until due; null for `known`.
- [x] **Step 4: `record_words`.** `rateDeckWords` with `onlyIfDue` and `onSaved: gradeCardsOfDeckWords`; its `unknown` ids go to `rateSavedCards`; the answer joins both. Refusal when nothing matches: "No word has these ids. Use the ids from get_words."
- [x] **Step 5: Checks.** `npm run typecheck`, `npx eslint src`, `npm test` pass.
- [x] **Step 6: Gate. Ask the user for one test write:** one saved deck word and one expression, restored afterwards. Then start this worktree's dev server, copy the affected rows to the scratchpad, and call `/api/mcp` with the SDK's client (key from `.env`, never printed):

| Call | Expected |
|---|---|
| Save both as `good`, plus a made-up id | 2 saved, 1 in `unknownIds` |
| The same call again | 0 saved, 2 in `notDue`, rows unchanged |
| `rateSavedCards` for a card under another user's id | `unknown`, row unchanged |
| `get_words` | Neither word; `savedDone` 2, `savedWaiting` down by 2 |
| `/vocabulary/review` and `/notebook` | The deck word's card is no longer due |

- [x] **Step 7: Restore those rows**, delete the test ratings by id, and show that the counts of Task 2 are back.

### Task 4: Docs and release

- [x] **Step 1: Docs.** Operations page: the day (10 new, 10 saved, due, 80 in all), which cards are taught and in what order, `savedWords`, that a leaked key also reads saved words with their sentences; remove the limit "Looked-up words are not included". `CLAUDE.md`: add `saved-words.ts` to the `/api/mcp` line.
- [x] **Step 2: Final checks:** `npm run typecheck`, `npx eslint . --ignore-pattern 'scripts/.tcf-cache/**'`, `npm test`, `npm run build`. Read the whole diff: no exam text, no key, no personal data.
- [ ] **Step 3: Gate. Ask the user** before the commit, the push and the pull request.
- [ ] **Step 4: After the deploy, with the user:** one lesson in Claude. Check that a saved word comes with its sentence and that the lesson length feels right. If `savedWords` is missing, reconnect the connector.
