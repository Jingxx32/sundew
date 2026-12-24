# Deck words: FSRS schedule and batch saving

Short design (small change), approved 2026-12-24. Builds on the
[vocabulary connector](2026-12-24-vocabulary-connector-design.md).

## Why

Saving after every word interrupts a chat lesson, and gets worse with more words. The fixed
1/2/4/8/16-day steps treat easy and hard words alike and stop after a month; the user wants the
memory curve Anki uses.

## Goals / non-goals

- Goal: one save per batch of words in Claude.
- Goal: the site and Claude schedule deck words with FSRS, Anki's algorithm.
- Goal: no progress lost; existing words keep their next review date.
- Non-goal now: fitting parameters to this user. Each rating is stored so it can be done later.
- Non-goal: looked-up words and notebook cards. They keep the Leitner steps in `leitner.ts`.

## Approaches considered

1. **FSRS through `ts-fsrs` (picked).** The maintained open-source implementation, MIT. Version 5,
   because 6 requires Node 24.
2. SM-2, Anki's older algorithm. Simple to write, but less accurate and not what Anki recommends.
3. Longer fixed steps. No library, but still the same for every word.

## Design

**Schedule** (`src/lib/vocabulary/memory.ts`, pure). Default parameters, 90% retention, no random
spread, so the button shows the interval the word gets. Whole days only: Anki's repeats within the
day happen in the chat instead.

**Ratings**: `again`, `hard`, `good`, `easy`, and `known` (never shown again, not a review). As in
Anki, `hard` is a pass; needing a hint is `again`.

**Status.** `mastered` now means the next interval is 21 days or more (Anki's "mature"). Mastered
words still come due, and a miss puts them back to `learning`. A word is due when `due_at` has
passed, whatever its status; `known` words have no `due_at`.

**Data.** `user_vocab_deck_progress` gains `stability` and `difficulty`. New table
`vocab_deck_reviews`: one row per rating. `box` stays for the deployed code and is no longer read;
drop it in a later migration.

**Existing words** have no FSRS values. At their next rating, the interval they were given becomes
their stability, with the difficulty of a first `good` (`again` if they were ever missed). No data
migration, and words the old code grades before the deploy are covered too.

**Saving.** `record_words` replaces `record_word`: up to 50 results in one call and one
transaction. Claude calls it when the batch is finished or the user stops. It rates the first try;
a missed word is asked again before the batch ends. The earlier rule stays: a word counts only when
it is new or due. If an id appears twice, the first result counts; unknown ids are reported and do
not block the rest.

**Site.** The buttons become Again / Hard / Good / Easy, each with its next interval. "Already
know" keeps its place above the card and the K key; 4 is now Easy.

## Known limits

- Closing the chat before the save loses that batch's results. Going back and asking Claude to save
  recovers them.

## Mixed lessons and a daily plan (added the same day)

A chat is slower than clicking cards, so new and old words are taught differently and mixed.

- **One level per lesson**, new and old words alike: the user finishes a level before the next one.
  Words due in other levels are only mentioned.
- **Steps come from the server** in teaching order, so the mix does not depend on Claude: `learn`
  (meaning, example, own sentence), `review` (one quick question), `check` (the new word again, a
  few steps later, in another exercise). A new word is rated on its `check`.
- **A day** has a fixed number of new words (10) and a limit for new and old together (80), both on
  the Settings page. New words keep their place; the longest overdue old words fill the rest. When
  old words do not fit, Claude says so; new words are not reduced automatically. A simulation puts
  10 new words a day at about 80 words in total after six months.
- **A lesson** is about 15 words with at most 5 new, so a day's new words spread over its lessons.
- **Due dates are calendar days** in the learner's time zone, as in Anki. Before, a word studied at
  9 pm was not due the next morning.
- The site's own review pages count towards the day but do not stop at the limit.

Rules are in `src/lib/vocabulary/daily-plan.ts`.

## Verbs and pronunciation (added the same day)

By frequency alone, 60% of the first 20 A1 words were verbs, and each verb also brings its
conjugation.

- **Order:** within a level, verbs are spread evenly (about 1 in 5); verbs and other words each stay
  in frequency order. The order is the deck's own `rank`, so the site and Claude share it
  (`spreadVerbs` in `src/lib/vocabulary/deck-curation.ts`; applied by `npm run vocab:build-decks`).
- **Teaching a verb:** its meaning, the je and nous forms in the present, and the past participle.
  No conjugation tables.
- **Hearing a word:** an MCP Apps card with a play and a slow button. It uses the dictionary's
  recordings and otherwise the device's French voice. It is one page without outside scripts; the
  only outside address it may load from is `https://upload.wikimedia.org`.
