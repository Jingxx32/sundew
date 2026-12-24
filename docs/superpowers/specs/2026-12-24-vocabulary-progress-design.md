# Vocabulary progress: growth card and word map

Short design (small change), approved 2026-12-24.

## Why

The vocabulary page only counts words that are "known" or "mastered". A word is mastered after
an interval of 21+ days, about 17 days in, so a learner who has started 28 words reads
"1 / 8,009 known (0%)". The page should answer "how much have I progressed?" first.

## Goals / non-goals

- Goal: the top of `/vocabulary` shows progress that moves every day words are learned.
- Goal: a level page shows at a glance which packs are started.
- Non-goal: streaks, badges, targets, or comments on days without practice.
- Non-goal: a list of the words of the current pack (dropped by the user; the pack list below
  the map already shows them).
- Non-goal: a history of memory stages. Only the day a word was started is stored for all words.
- Not changed: scheduling, the study page, the lookups tab, Today.

## Approaches considered

1. **A + C (picked).** Growth card on `/vocabulary`, word map on the level page.
2. B, exam coverage as the headline with milestones. Rejected: it answers "am I ready for the
   exam?". It stays as one line on the growth card.
3. C only. Rejected: a map shows where the learner is, not how fast they got there.

## Design

### Growth card, top of the Leveled decks tab

Replaces the banner with "x / 8,009 known". From top to bottom:

1. **Words learned**: a big number, "+N in the last 7 days", and a line of the running total
   from the first day to today. Pointing at a day reads out its date and total.
2. **Memory stages**: one bar with a legend.
   - Just learned: the next review was set less than 7 days ahead.
   - Settling: 7–20 days ahead.
   - Mastered: 21+ days, the status the app already has.
   - Already knew: marked "known" without being studied. Grey, and not in the big number or the
     line, so marking 100 easy words does not look like 100 words learned.
3. **Coverage**: "Your words make up 13% of the vocabulary in TCF questions." Each question
   counts a word once; words the learner already knew count too.
4. **Today**: "Today: 0 of 10 new words · 15 due", with the daily limits Claude's lessons use.
   The button names the level it opens and that level's count ("Review 14 in A1"). Today it
   shows the total of all levels but opens only one.

Before the first word, the card keeps the current text ("Start with A1 and skip words you
already know") and shows no chart. The line appears once words were learned on two days.

### Level cards on the same page

Same size and buttons. The bar uses the same four stages, and "x / 1,106 known" becomes
"x / 1,106 started".

### Word map, level page

Replaces the progress summary above the tabs:

- "26 / 1,106 started" and the stage bar for this level.
- "All 56 A1 packs": one square per pack in deck order, filled from the bottom by the share of its
  words that are started.
- Pointing at a square, or moving with the arrow keys, reads out "Pack 3 · 5 of 20 started".
  Clicking it, or pressing Enter, opens that pack in the list below.
- Marking words as known in the list updates the map at once.

### Data

- Everything comes from `user_vocab_deck_progress` (`created_at`, `status`, `due_at`,
  `last_reviewed_at`, `review_count`) and `vocab_deck_entries.total_count`. No migration, no AI calls.
- "Known" with at most one rating counts as already knew; with more, the word was studied and
  counts as learned.
- Days use the saved time zone, as on Today.

## Left to the builder

Chart markup, exact spacing, and shades. Stages use one blue from light to dark (the heatmap
tokens). One unit test file for the pure rules: stage of a word, running total by day.

## Known limits

- A forgotten word moves back a stage, so the bar can shrink. The big number does not.
- Setting a word back to "New" deletes its row, so it leaves the line, past days included.
- Rebuilding the decks changes the question counts, so coverage can move by itself.
- An account whose saved time zone is UTC sees evening study on the next day.
