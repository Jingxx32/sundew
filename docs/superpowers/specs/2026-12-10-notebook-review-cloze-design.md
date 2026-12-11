# Notebook review as fill-in-the-blank

Date: 2026-12-10
Status: Approved by the author (2026-12-10). Built after
[word review as fill-in-the-blank](2026-12-10-word-review-cloze-design.md), and reuses its
answer comparison, hint rule and card layout.

## Why

Notebook review (`/review/session`, notebook phase) covers the tutor's records: grammar,
hearing, comprehension, and tutor word records. For members, one AI call per session writes
a four-option question per card; without a question (guests, AI failure, budget spent) the
card is a self-graded flashcard. The author finds this flashcard-like and wants typed
answers built from the record's point, like the new word cards.

## Goals

- Grammar, hearing and tutor word records get a fill-in item: a new French sentence that
  applies the record's point, with one blank; the learner types what fills it.
  - **Grammar** and **word records:** the English translation of the sentence is shown, so the
    intended form is unambiguous (tense, person, meaning).
  - **Hearing:** the full sentence is read aloud, the blanked sentence is shown, and the English
    appears only after answering (same as the Misheard word card: replay, slow).
- Graded in code, at once, with no extra AI call.

## Non-goals and anti-goals

- English → French sentence translation graded by AI: discussed, not chosen. Revisit only if
  fill-in feels too narrow in use.
- **Comprehension records keep the four-option question.** Their point is a reading strategy,
  which a single blank cannot test.
- No change to scheduling, to how records are made, to the generation timing (one call per
  session, started while words are reviewed), or to the model (the tutor model).
- The self-graded flashcard stays as the fallback when there is no item.
- Anti-goal: an item answerable without the point (the answer visible in the instruction,
  the English giving away the French form, or a blank that several unrelated words fit).

## Design

### The item

A second item shape next to today's multiple-choice one:

```
{ format: "cloze",
  instruction: string,   // English, e.g. "Complete with the right form of the verb."
  sentence: string,      // French, exactly one "___"
  en: string,            // English translation of the whole sentence
  answers: string[],     // 1–3 accepted fillings, best first
  spoken: string | null  // hearing: the full French sentence to read aloud; else null
}
```

The multiple-choice shape stays for comprehension, and for old rows in
`tcf_note_reviews.generated` (the jsonb type becomes a union; existing rows are untouched).

### Generation

`REVIEW_SYSTEM_PROMPT` and `ReviewBatchSchema` change so the model writes the cloze shape for
grammar, hearing and vocabulary cards and the current shape for comprehension. Rules carried
over: apply the point, new material, never the source question's sentences, honour the
topic. New rules: one blank only; the blank is the point (the form, preposition, pronoun,
agreement), not a neighbouring word; `answers` lists only fillings that are fully correct in
that sentence; the answer must not appear in `instruction`.

`validateReviewItem` checks, per shape: exactly one `___` in `sentence`; 1–3 non-empty
answers, each at most 40 characters; no answer appears in `instruction`; for hearing,
`spoken` equals `sentence` with the first answer filled in (after normalising spaces and
case). An invalid item maps to null, so that card falls back to the flashcard, as today.

### Card and grading

- Same layout as the word card: sentence with a blank, English under it (not for hearing
  before answering), input, Hint, I don't know, Check. Comprehension keeps today's options.
- `gradeNotebookCard` takes the typed answer and the hint flag for a cloze item. It validates
  the item as today, then compares with the word cards' helper (`normalizeFillAnswer`,
  accent differences accepted and shown).
- Hint: first letter and letter count of the first accepted answer; hint used and correct →
  box unchanged, due tomorrow. Same rule as word cards.
- After answering: the accepted answer, the English (for hearing), and the record's note as
  today.

### Files that change (expected)

- `src/lib/db/schema.ts`: `TcfGeneratedReviewItem` becomes a union (type only, no migration).
- `src/lib/ai/tutor.ts`: the review prompt.
- `src/lib/tcf/tutor/schemas.ts`: `ReviewBatchSchema`, `validateReviewItem`.
- `src/lib/actions/tcf-notebook.ts`: `gradeNotebookCard`.
- `src/app/api/tcf/notebook-review/route.ts` and `review-session.tsx` (`itemsFor`): accept the
  new shape.
- `src/app/(main)/review/session/_components/notebook-review-runner.tsx`: the fill-in card,
  sharing the word card's input and reveal pieces.

## Verification

1. Generate items for the author's due notebook cards on localhost (one AI call, the normal
   per-session cost) and show the author the items with counts: cards, cloze / choice /
   invalid. Judge them by reading before wiring the UI.
2. `npm run typecheck`, `npm run lint`, `npm test`; exercise a grammar, a hearing and a
   comprehension card plus a fallback flashcard on localhost.
3. Check the staged diff for TCF text before committing.

## Left to the builder

Prompt wording, and how the word card's pieces are shared between the two runners.
