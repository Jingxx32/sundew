# Saved words in the vocabulary connector

Short design (small change), approved 2026-12-24. Builds on the
[vocabulary connector](2026-12-24-vocabulary-connector-design.md) and the
[FSRS design](2026-12-24-deck-fsrs-design.md).

## Why

Words and expressions saved to the notebook while doing TCF questions should be learned in the
same Claude lessons as the deck words, with the sentence they were met in. Today `get_words`
returns deck words only, in frequency order.

Many saved cards are words that are also in a deck. The rest, mostly expressions, are in no deck, so
the connector cannot reach them at all. Most cards have a sentence, and some dictionary meanings are
wrong for that sentence.

## Goals / non-goals

- Goal: 10 saved words a day **on top of** the daily new words. They never take a new word's place.
- Goal: Claude teaches the meaning the word has in its sentence.
- Goal: expressions that are in no deck are taught too.
- Goal: a word learned in Claude is not still waiting in the site's own review.
- Non-goal: grammar cards, a setting for the 10, any page change, any AI call, any migration.

## Approaches considered

1. **Saved words inside the daily lesson, with their own 10 places (picked by the user).** The
   daily new words go on as before. The day gets longer.
2. Saved words first, inside the 10 new words. Same day length, but the deck stops for weeks.
3. A separate tool for saved words. Small, but the user must ask for it each time, and the
   words that are also in a deck would be taught twice.
4. Add the expressions to the decks. Decks are shared by every user; personal cards do not belong
   there.

## Design

**A day.** 10 new deck words, then 10 saved words, then due words up to the daily limit, which
stays at 80 for everything together. When the limit is short, due words wait, not new or saved ones.
A saved word that is also in a deck counts as saved, not as new, and the deck's new words skip it.

**Which saved words.** Active vocabulary cards not started yet (no rating in the schedule the card
uses, see Schedule), of any level, newest first, so
what was met today is taught while it is fresh.

**A lesson** stays at about 15 words with at most 5 to learn, now shared between new and saved
words. The steps stay `learn`, `review` and `check`.

**What Claude gets.** A saved word carries `saved: true`, `metIn` (its sentence) and, for a tutor
card, the card's title and explanation. The tool description says: teach the meaning it has in
`metIn`; if the dictionary meaning does not fit, ignore it; ignore stray page text in the sentence.

**Schedule.** One schedule per word, all existing:

| Card | Schedule | Id in the lesson |
|---|---|---|
| In a deck | FSRS deck progress | deck entry id |
| Not in a deck, added from the dictionary | its vocabulary gap (Leitner) | card id |
| Not in a deck, written by the tutor | the card itself (Leitner) | card id |

Due cards that are in no deck join the due words of any lesson. In Leitner, `again` is a miss,
`hard`, `good` and `easy` are a pass, and `known` ends the reviews. As for deck words, a rating
counts only when the card is due.

**The site follows.** Rating a deck word in Claude also grades its saved card, if that card is due.

**Asking for more.** `get_words` gets `savedWords`, like `newWords` and `oldWords`. `get_words`,
`record_words` and `get_progress` report today's saved count next to the new count.

## Code

- `daily-plan.ts`: the saved share in `planDay`, `splitLesson` and `mixLesson`; tests extended.
- New `src/lib/vocabulary/saved-words.ts`: reads and grades saved cards for one `userId`.
- `deck-service.ts`: day counts split new from saved; the lesson's new words skip saved ones.
- `connector/lesson.ts`, `connector/server.ts`: the new steps, fields and descriptions.
- `tcf-notebook.ts`: the write part of card grading moves to a shared function; same behaviour.
- `docs/operations/vocabulary-connector.md`: the new rules, and that the key now also reads saved
  words and their sentences.

Built on its own branch from `main`, after the speaking connector is merged: that work is changing
`connector/server.ts` now.

## Known limits

- A day has about twice as many words to learn: 20, or about 4 lessons instead of 2.
- When about 10 cards or more are saved a day, the waiting ones do not run out, and with newest first
  the oldest wait longest. Asking for more in the chat clears them faster.
- Reviewing a deck word in the site's saved-word review does not change its deck progress, so Claude
  may still teach it once.
- After its first lesson, a saved deck word comes back with its level, like any deck word.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test`.
- Real data, read only: one lesson and one day plan, with counts of new, saved and due words; no
  word twice; all cards that are in no deck reachable.
- Real write, after the user's OK because the database is production: one deck word and one
  expression rated, the call repeated (no change), both checked on the site, then restored.
