# Writing home layout — match Reading / Listening

Short design (small change). Approved approach: re-lay out the Writing home
(`src/app/(main)/practice/page.tsx`, the `WritingHome` component) so it reads like
the TCF skill page (`_components/tcf-skill-page.tsx`).

## Why

Reading and Listening share a calm three-tier home: one hero card, two equal cards,
one quiet strip. Writing's top card already matches, but below it the page drifts:

- Mock exams sits in a 1 : 1.45 row beside "Write your own", so it is squeezed
  ("Sets completed" wraps to two lines).
- "Write your own" carries a second gradient "Quick write" panel that competes with
  the Task practice "Quick start" — two primary actions of equal weight.
- Recent feedback + Focus areas use 1.45 : 1 instead of the skill pages' 1 : 1.
- Focus areas plays the role of Reading's "Mistakes" card but isn't placed like it.

## Goals / non-goals

- Goal: same rhythm as Reading/Listening — hero, equal pair, then lighter content.
- Goal: one primary action above the fold (Quick start).
- Non-goal: no data, action, or query changes; no new components beyond a small
  local strip; no change to the task page (`?taskId=`) or the feedback page.
- Anti-goal: hiding Quick write or Library entry for users without TCF access, for
  whom writing your own is the main thing to do.

## Approaches considered

1. **Mirror the skill page (picked).** Reorder into hero / equal pair / full-width
   list / slim strip, reusing `HomeCard`, `StatTile`, `FocusAreas`.
2. Keep the order, only equalise column ratios. Cheaper, but leaves the double
   gradient and the squeezed Mock exams card's neighbour unchanged.
3. Build a shared skill-home layout component for all four skills. Over-built for
   one page; Speaking has no equivalent yet.

## Layout (TCF access, `exam` present)

```
[ Task practice · Train by task ]                       unchanged
[ Mock exams ]            |  [ Recent focus areas ]     md:grid-cols-2, 1:1
[ Recent feedback ]  full width, 2-column tiles         only if any
[ Sample tasks ] [ Your saved writing ]                 guests only, unchanged cards
[ Write your own strip ]                                 slim, no gradient
```

- **Focus areas card**: keep `FocusAreas` and its "Writing error archive" header
  arrow; drop the duplicate in-body "Writing error archive" link (the header arrow
  already goes there), matching Mistakes' single entry point.
- **Recent feedback**: always `md:grid-cols-2` (no more `!exam` condition).
- **Write your own strip**: a bordered rounded-[18px] row in the SmartReviewCard
  idiom but solid border (it is a live feature, not "coming soon"): title
  "Write your own", one line of copy, then `QuickWriteButton compact` and a soft
  "Open Library" button. Stacks on mobile. `MembersOnlyNote` still shows for guests.

## Layout (no TCF access, `exam` null) — my call

Writing your own is the main action here, so the full "Write your own" card
(with its Quick write panel) stays as the hero; below it the same equal pair idea:
`[ Recent feedback ] | [ Focus areas ]` at 1:1 (or Focus areas alone at full width
when there is no history). Guest graded samples keep leading, as today.

## Left to the builder

Exact copy for the strip's one-liner; spacing values follow the existing cards
(`mt-5` between tiers, `gap-5`). Verify with `npx tsc --noEmit && npm run lint`
and a look at `/practice` as member, guest, and at mobile width.
