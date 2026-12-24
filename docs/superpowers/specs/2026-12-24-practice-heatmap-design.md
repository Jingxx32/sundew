# Practice heatmap on Today

Short design (small change), approved 2026-12-24.

## Why

Today only shows "practised on N days" for the current week. It does not show which days,
how much, or anything older than Monday.

## Goals / non-goals

- Goal: see at a glance how many TCF questions were answered on each of the last 12 weeks'
  days, with the other practice of that day one hover away.
- Non-goal: streaks, targets, badges or any message about empty days (PRD §7.4.2, §11.2
  exclude streaks and recommend "active days").
- Non-goal: a full-year grid. Data starts 2026-11-29, so a year would be about 90% empty.

## Approaches considered

1. **12-week card on Today, coloured by TCF questions (picked).** Fits the data there is and
   answers "how many questions did I do".
2. Colour by every answered item, words included. Rejected: 20 word reviews take a few
   minutes and would look the same as 20 TCF questions.
3. Put it on Progress. Rejected: the request was for the home page.

## Design

- Own card directly under "This week": the grid, plus two totals (TCF questions, days
  practised), all over the same 12 weeks.
- One column per week, Monday first; days after today are not drawn.
- Shade by TCF answers that day (drill, review and exam; every answer counts, repeats
  included): 1–4, 5–9, 10–19, 20+. A day with only other practice (word reviews, notebook
  cards, conjugation, writing, speaking) gets the lightest shade.
- Hover, tap or arrow keys show that day's breakdown in a line under the grid.
- Hidden below 5 practised days. This also hides it for new guests, whose sample workspace
  has no TCF answers.
- Days use the saved time zone, like the rest of Today.
- No migration, no AI calls. "This week" and the heatmap read practice times from the same
  query, so their day counts cannot disagree.

## Known limits

- Reimporting a TCF set deletes its answers (cascade), so past counts drop.
- An account whose saved time zone is still UTC sees evening practice on the next day.
