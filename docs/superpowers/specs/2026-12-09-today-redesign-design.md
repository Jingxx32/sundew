# Today page redesign

Date: 2026-12-09
Status: Approved by the author (mockup approved; build in one change, "approach 2")

## Why

Today was a stack of link hubs: a greeting, one rule-picked activity with "Choose another",
a Review card that repeated that activity when it was a review, four skill tiles and three
weekly numbers. The author wants it to look and work like the Listening / Reading homes
and to answer three things at a glance: what review is due today and how far along it is,
where the exam goal stands, and what was actually learned this week.

## Goals

- Same page language as the skill homes: 56px display title, `HomeCard` frames with the round
  dark action button, `StatTile` / `BigNumber`, 1180px column.
- One review goal for the day across the three queues, with progress.
- The goal (target CLB, exam countdown) as its own card; editing it is the card's action.
- Four skill cards that pick up where the learner left off.
- "This week" as a learning record: what was learned, not scores.

## Non-goals and anti-goals

- No AI planning assistant yet (discussed; postponed). No rule-picked activity either.
- Nothing that reads like an OKR: no accuracy deltas, red/green arrows or week-over-week
  comparisons on Today (the author rejected that draft).
- No new settings, tables or migrations. The frozen review state stays frozen.
- No greeting.

## Approaches considered

1. Two steps (top half first, then the learning record after a look at real data), deleting
   the old recommendation.
2. **Chosen:** everything in one change, deleting the old recommendation.
3. Two steps, keeping the old recommendation code unused as a future baseline.

The author chose 2. The old recommender (`src/lib/today/recommendation.ts`,
`review-activity.ts`, their tests, `selectTodayActivity` / `startTodayActivity`, the
`today_focus` setting) is removed; git history keeps it for Stage 3's baseline.

## Layout (top to bottom)

1. Header: `h1` "Today", subtitle with the local date (user's time zone).
2. Guest "Start here" card, unchanged, guests only.
3. Row `md:grid-cols-[2fr_1fr]`:
   - **Review · Today's goal** (`HomeCard`, action → `/review`). Built like the Question bank
     card: a gradient panel with "Done today N / T", a progress bar and *Start review*; beside
     it three cells (Listening, Reading, Vocabulary), each with its due count and split, linking
     to `/review?skill=…`.
   - **Goal** (`HomeCard`, pencil action → `/settings`). TCF mode: "TCF target" (CLB n, about
     CEFR) and "Days left" (n, until date). General mode: direction and practice level.
4. Four skill cards (`lg:grid-cols-4`), each a `HomeCard` linking to its skill page:
   - Listening / Reading: "Last time · level · date" and *Continue <level>*, or "Not started yet"
     and *Start with <first level>*; a muted line with questions tried of the total in scope.
   - Writing: last piece date and prompt, *Write*; muted count of pieces.
   - Speaking: last session date and kind, *Practise*; muted count of sessions.
   - Without access (guests on locked features, TCF switched off), the card says so and links
     to the page's preview.
5. **This week · what you learned** (`HomeCard`, action → `/notebook`), "Dec 7 – 13 · practised
   on N days", four tiles; an empty tile is hidden, and an empty week shows one invitation line.
   - New words: lemmas first looked up this week (`user_vocabulary.looked_up_at`), with gloss.
   - Notes you took: notebook cards (not vocabulary) created this week, topic label + point.
   - Now you've got it: words that reached *mastered* this week, notebook cards mastered this
     week, and TCF questions answered right in review mode this week.
   - Wrote and spoke: submissions this week with the most frequent error type; speaking
     sessions this week.

## Data rules

- Day and week boundaries use the study goal's time zone (`zonedStartOfDay`,
  `startOfLocalWeek`), as before.
- Review goal (chosen: "clear what is due today"): target = done today + due now, per queue.
  - Due now: TCF retry count + due notebook cards per skill (unsorted cards count as listening,
    as on `/review`); due vocabulary gaps with a translation.
  - Done today: distinct TCF questions answered in `review` mode today, notebook reviews today
    (skill from the card's locator), distinct vocabulary gaps reviewed today.
- Days practised: local dates this week with any TCF answer, notebook or word review, writing
  submission, speaking session or conjugation answer.
- TCF parts read 0 / hidden without TCF access; nothing here calls paid AI.

## Left to the builder

Component split under `today/_components/`, query shapes, copy for empty states, and small
`HomeCard` extensions (a custom action icon and label) that keep the skill homes unchanged.
