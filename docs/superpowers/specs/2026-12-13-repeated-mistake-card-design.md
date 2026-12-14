# Repeated-mistake card on the writing feedback page — design

**Status:** draft for review, 2026-12-13. Not built.
**Context:** first step of the revised tutor direction (`2026-12-13-ai-tutor-agent-design.md`, §0):
the tutor speaks first after an essay, before any chat or agent loop exists.

## Intent

When a learner opens the feedback for an essay, the page tells them, unprompted, which of this
essay's mistakes they have made before, the way a teacher would say "you did this again".
It only flags repeated mistakes. It says nothing about improvements.

## Goals, non-goals, anti-goals

**Goals**
- Show at most 2 repeated mistakes at the top of the feedback page, as soon as the feedback is ready.
- The counts are exact and come from code, never from the model.
- One click from the card starts practice on that mistake.

**Non-goals**
- Progress messages ("you got elision right this time").
- Other sources (TCF answers, vocabulary, notebook): only writing errors use the 38 taxonomy
  leaves, so matching across sources needs a mapping first.
- Wording written by AI, and reminders anywhere other than this page.

**Anti-goals**
- Nagging. The card never shows more than 2 items, and it shows nothing when nothing repeats.
- Wrong counts, such as counting 5 accent errors in one essay as 5 times.
- A slower feedback page.

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. Compute when the page renders** (chosen) | The feedback page queries this learner's earlier essays alongside `getSubmissionWithFeedback`. | No migration and no AI cost. Always matches current data, including the 2026-12 leaf migration. Costs one small query per page view. |
| B. Compute when feedback is saved | `persistFeedback` stores the result in a new `submissions` column. | Needs a migration. The stored result goes stale whenever the taxonomy changes. |
| C. Model writes the reminder | Pass the learner's history into the feedback prompt. | Counts can be wrong, it costs more tokens and varies between runs. Rejected. |

The user chose A.

## Decided behaviour

- **Earlier essays.** The learner's submissions whose `submittedAt` is before this one, with feedback
  ready. Only the most recent **10** are counted. "Before this one" keeps the number stable: writing
  a new essay later does not change what an older feedback page says.
- **Repeated.** A leaf (`errors.subcategory`) that occurs in this essay and in at least **2** of
  those earlier essays. Counting is by essay, not by error. The card calls it the
  "Nth essay", where N = earlier essays with the leaf + 1.
- **Which 2.** The two leaves with the highest N. Ties go to the leaf seen most recently.
- **Each item shows:**
  - the leaf label, from `ERROR_TAXONOMY`;
  - "This time": this essay's `original` for that leaf (its first error by position), with no
    correction. The error card keeps the correction behind its "Show correction" click, and the
    card must not give it away;
  - "Last time": the same pair from the most recent earlier error with that leaf;
  - the rule: the `rules` row's `descriptionEn` for the leaf, the same text the error card shows,
    collapsed if long;
  - a **Practice →** button, reusing `TopPatternsAction` from the Progress page. It calls
    `practiceFromPattern` (one `generate` AI call, counted against the existing daily limit) and
    keeps its guest lock.
- **Language:** English, like the rest of the feedback page.
- **When nothing repeats,** including a learner's first two essays, the card is not shown.
- **While feedback is pending,** the card is not shown; it appears with the feedback.

```
┌ Same slip again ───────────────────────────────┐
│ -er / -é / -ez confusion · 3rd essay            │
│   This time:  j'ai manger                       │
│   Last time:  vous mangé   →  vous mangez       │
│   ▸ Rule                                        │
│                                     Practice →  │
└─────────────────────────────────────────────────┘
```

## Constraints

- Query through a server action in `src/lib/actions/`, scoped to the signed-in user, like every
  other data read (CLAUDE.md, Data flow).
- Keep the selection rule, from error rows to at most 2 reminders, a pure function. It gets
  one unit test, since the counting rules are where it could quietly go wrong. No UI test.
- Follow the feedback page's existing card components (`_components/`) and semantic tokens.

## Left to the builder

- The exact query shape, one query or two.
- Whether the rule text is collapsed by default.
- The card's heading wording, given in the sketch above.

## How to verify

Guests cannot submit writing (`writing: { guest: false }`), and the local dev server uses the
production database, so:

- **Selection rules:** unit tests on the pure selection function.
- **Query, against the real database in a rolled-back transaction** (as `npm run sample:check` does):
  1. Seed the sample workspace for a throwaway user. Both sample essays have an elision error.
  2. Add a third essay with one elision error (*que il*).
  3. Expect exactly "Elision · 3rd essay", with the sample essay's elision as "Last time".
  4. For the second sample essay itself, expect no items.
- **Visual check:** this needs a member account with three essays that share a mistake. The user
  decides how to get one, since writing test essays stores them in production.
- `npm run typecheck`, `npm run lint`, `npm test`.
