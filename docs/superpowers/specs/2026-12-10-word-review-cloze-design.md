# Word review as fill-in-the-blank

Date: 2026-12-10
Status: Approved by the author (2026-12-10), with the wrong-headword rule added after the sample check

## Why

Word review (`/vocabulary/review`, and the word phase of `/review/session`) asks an
"Unknown" card as French word → pick one of four English glosses. The distractors are
random glosses from the learner's own vocabulary, so they often differ in part of speech
and meaning and can be ruled out without knowing the word; five correct picks mark the word
mastered. "Misheard" cards play the word alone and ask for one of four lemmas.

The author wants recall in context instead: a French sentence with the word blanked out,
English context, and the learner types the missing word. Misheard becomes the same idea by
ear: the sentence is read aloud and the learner fills the blank.

## Goals

- Every word-review card is a fill-in-the-blank on one French sentence; the learner types
  the missing word.
- **Meaning card** (gap types `recognition` "Unknown" and `production` "To reuse"): the
  sentence with a blank, and the English translation of the whole sentence.
- **Listening card** (gap type `listening` "Misheard"): the sentence with a blank, read aloud;
  the English translation appears only after answering.
- A word's first review uses the sentence the learner met it in. Later reviews rotate through
  dictionary examples that have an English translation.
- After answering: the correct form, the lemma and its gloss, where the word was met (TCF
  locator or library document), and the original sentence when the card used a dictionary
  example.

## Non-goals and anti-goals

- No change to the Review page, Today, notebook review or the TCF retry queue, and nothing
  in the uncommitted page restyle in the working tree.
- No change to the review session page shell; only the word card inside it changes.
- No change to how gaps are created or to the three gap types in the data. Production gaps
  still feed writing tasks (`getProductionGapLemmas`) and still advance when used correctly
  in writing. The dictionary's To reuse mark stays. (This corrects an earlier proposal in the
  conversation to drop To reuse: only its review card merges with Unknown.)
- No new scheduling algorithm: Leitner 1/2/4/8/16 days stays, plus one hint rule.
- No paid AI for guests (`assertAiBudget` already blocks it); guests get the fallbacks.
- Anti-goal: a card that can be answered without knowing the word.
- Anti-goal: AI blocking review. A failed or slow translation never stops a session.
- Anti-goal: TCF sentences in tracked files (fixtures, tests, docs). Tests use invented
  sentences.

## Approaches considered (when the original sentence is translated)

1. **Chosen: at review time, cached on the word.** When a session loads, due cards that need
   their original sentence and have no cached translation are sent in one batched AI call,
   and the result is stored on the learner's vocabulary row. One code path covers every way a
   word enters review (Add to notebook, Misheard / To reuse marks, writing feedback, tutor) and
   every existing word, with no backfill script. Cost: a short wait the first time new words
   are due.
2. At save time, in the background, plus a one-off backfill for existing words. Review never
   waits, but every entry path needs the hook, marks (which are AI-free today, and open to
   guests) would start calling AI, and the backfill is a separate paid run.
3. Dictionary examples only. Free and available now, but never the sentence the learner met.
   The author chose the original sentence first.

The author chose 1.

## Design

### The card

```
 3 / 12 · Unknown · Box 1                         Mastered · Dismiss
┌──────────────────────────────────────────────────────────────────┐
│  Le serveur nous a fait ________ un vin de la région.            │
│  The waiter had us taste a wine from the region.                 │
│                                                                  │
│  [ Type the missing word…                     ]   Hint           │
│  I don't know                                      [ Check ]     │
└──────────────────────────────────────────────────────────────────┘
 after answering:
  ✓ déguster: to taste  🔊      (or: ✗ Answer: déguster; You wrote: …)
  Met in CE-T12-Q7 · "the original sentence" (only when this card used an example)
                                                          [ Next ]
```

(The example sentence is invented.)

- **Meaning card:** blanked sentence, English translation under it, a speaker button that
  reads the full sentence. Reading it aloud gives away the word, so the button is only on
  the answered card for meaning cards.
- **Listening card:** the full sentence is read once automatically when the card appears; a
  replay button and a slow button (speech rate 0.75). The blanked sentence is shown, the
  English is hidden until answered. Without browser speech support the card falls back to a
  meaning card.
- **Hint** shows the first letter and the letter count of the expected form (`d _ _ _ _ _ _ _`).
- **I don't know** grades the card wrong and reveals the answer (same as notebook review).
- Mastered / Dismiss stay as today. Keyboard: Enter checks, Enter again goes to the next card.
- The card keeps `data-dict-source="none"` so a look-up inside it cannot reveal the answer.

### Which sentence a review uses

`n` = earlier attempts on this gap (rows in `vocabulary_review_attempts`, any grading method).
No new state. For the merged card below, `n` comes from the Unknown gap.

1. `n = 0`: the original sentence, when there is one.
2. `n ≥ 1`: dictionary examples that have English and contain a form of the word, in turn by
   `n`. If there are none, the original sentence again.
3. Fallbacks, in order, when the chosen source is missing:
   original sentence with a translation → dictionary example with English → original sentence
   without a translation (the word's gloss shown in place of the English) → no sentence at all
   (the gloss alone; the learner types the word, which is today's To reuse card).

A listening card needs no English before answering, so the original sentence without a
translation is a full listening card.

### The original sentence

Taken in this order: the notebook word record's `tcf_notes.sentence` (already one sentence);
otherwise `sentenceAround(user_vocabulary.sentence_context, surface)` (that column can hold a
whole text block, up to 2000 characters). Writing-feedback gaps usually have neither, so
they start on dictionary examples.

Without an AI result (guests, failures), the original sentence is blanked in code: first the
stored surface (the form the learner clicked, which is in that sentence), then the same
form search used for dictionary examples. If neither is found, the original is skipped.

### Cache on the word (migration)

New nullable columns on `user_vocabulary`:

- `cloze_fr` text: the single sentence used as the original.
- `cloze_answer` text: the exact form of the word as it appears in `cloze_fr`.
- `cloze_en` text: the English translation of `cloze_fr`.
- `cloze_at` timestamp with time zone: when it was made.
- `cloze_same_word` boolean: false when the word in the sentence is not this entry (see below).
- `cloze_gloss` text: the AI's English meaning of the word as used in `cloze_fr`; shown in
  the reveal when `cloze_same_word` is false.

Generated with `npm run db:generate`, applied with `npm run db:init`. `user_vocabulary`
already has `user_id`, so account and guest deletion need no change. Once cached, the
original stays fixed even if the word is looked up again in another sentence.

### The AI call

- When `/vocabulary/review` or `/review/session` loads for a member or admin, collect the due
  cards that need the original sentence and have no cache. If there are any, call
  `assertAiBudget("lookup")`, then one `getChatAI("lookup")` call (with `...REASONING`) for up
  to 20 sentences.
- Input per item: id, lemma, the surface the learner clicked, and the text (trimmed to the
  sentence, at most about 400 characters). Output per item: `{ sentence, answer, en }`: the one
  sentence, the exact form of the word in it (including elisions such as *l'*, *s'*, and the
  whole verb form such as *s'est trompé* when the word is a reflexive verb), and an English
  translation of the sentence. Also `sameWord` (is the word in the sentence this lemma, in
  this sense's part of speech?) and `gloss` (its meaning in this sentence).
- Validated with Zod and in code: `answer` occurs in `sentence` at word boundaries;
  `sentence` comes from the input text; length limits. An invalid item is not cached and that
  card uses the fallbacks; it is tried again next session.
- The page shows a loading state ("Preparing your cards…") while it waits. A time cap (about
  10 seconds) sends every waiting card to the fallbacks.
- Cost: DeepSeek Flash, about 2–3k input and 1–2k output tokens for 20 sentences, well under
  US$0.01 per session; one call against the `lookup` budget (300 a day). Only words reviewed
  for the first time ever trigger it.

### Saved under the wrong word

Some words were saved under the wrong headword (in the author's cards: *la gare* saved as
*garer*, *le cours* as *courir*, the adverb *ensemble* as the noun). When the AI says
`sameWord: false`, the card only ever uses the original sentence (no dictionary examples),
the reveal shows `cloze_gloss` instead of the stored gloss, and a note says the dictionary
picked the wrong word, so the learner can Dismiss it and add the right one. Guests and
failed calls have no flag; their cards behave as before.

### Order within a session

Cards whose original sentence is the same (several words saved from one sentence) are not
placed next to each other, so one card's blank is not answered by the one before it.

### Blanking a dictionary example (no AI)

From the word's dictionary entry (the notebook record's `dictionary_entry_id`, else
`entryIdsForLemmas`): AI examples first, then the senses' Wiktionary examples, keeping only
those with English. Find the word in the French text using the entry's `dictionary_forms`
plus the lemma, longest form first, case-insensitive, at word boundaries, allowing an elided
prefix (*l'*, *d'*, *s'*, *qu'*). An example with no match is skipped.

### Grading (server side)

- The client receives the blanked sentence, the English, and a variant id (`met` or the
  example's index). The expected form is not sent before answering. `gradeGapReview` takes
  the variant and the hint flag, rebuilds the expected form on the server and grades.
- Comparison uses the existing `normalizeFillAnswer` (ignores case, accents, surrounding
  punctuation).
  - Exact match, or a match that differs only in accents → correct; when the accents differ,
    the answer shows the right spelling.
  - The lemma (or the stored surface) instead of the form in this sentence → correct, and the
    answer shows the form the sentence needed.
  - Anything else, or I don't know → wrong.
- **Hint rule:** hint used and correct → box unchanged, due tomorrow; recorded with
  `grading_method = "objective_hint"`. Hint used and wrong → graded wrong as usual.
- When one word has both a due Unknown gap and a due To reuse gap, the session shows one
  meaning card and the answer grades both gaps (each with its own request key, since
  `request_key` is unique per user). Mastered / Dismiss on that card apply to both.
- The hint outcome keeps the existing "no longer due" check that objective grades have.
- Cards still need a gloss (`user_vocabulary.translation`), as today, so the due counts on
  Review and Today keep matching the session.
- The response carries what the reveal needs: expected form, lemma, gloss, where the word was
  met, and the original sentence when the variant was an example.

### Removed

The four-option recognition and listening cards, and the distractor-pool query in
`getDueGapCards`.

### Files that change (expected)

- `src/lib/db/schema.ts` and a new migration (the four columns).
- `src/lib/actions/vocab-gaps.ts`: `getDueGapCards` builds fill-in cards; `gradeGapReview`
  takes the variant and the hint flag.
- New `src/lib/vocabulary/word-cloze.ts`: pure helpers (choose the variant, find and blank the
  form, compare answers), with one small unit test on invented sentences.
- New `src/lib/ai/word-cloze.ts`: the batched prompt and its Zod schema.
- `src/lib/vocabulary/gaps.ts` / `leitner.ts`: the hint outcome.
- `src/app/(main)/vocabulary/review/_components/gap-review-runner.tsx`: the new card.
- `src/hooks/use-speech.ts`: an optional speech rate for `speakFrench`.
- `/vocabulary/review` and `/review/session`: the loading state.

## Sample check (done 2026-12-10)

The author's 56 active cards are all Unknown, all box 1 (53 due). 49 have an original
sentence (notebook record), 6 have none (typed look-ups), 51 have an English dictionary
example. Forms in sentences are often inflected (*cherche*, *longue*, *dents*); examples use
reflexive forms (*s'est blessé*: blank *blessé* only) and elided prefixes (*L'ensemble*).
Stored contexts can include a question's A–D options; the notebook sentence is clean. About
one card in ten is under the wrong headword (rule above).

## Verification

1. **Before any code (done):** read about 20 of the author's due cards (read-only query on
   production) and list what varies: sentence lengths, whether `sentenceAround` finds the
   word, how often the form in the sentence differs from the lemma, elided and reflexive
   forms, how many dictionary examples have English and contain a form. Show the list to the
   author before writing the blanking code. This needs the author's permission.
2. After building: run the card builder over the author's real due cards and paste the counts
   (cards, original / example / fallback, AI ok / invalid / failed).
3. `npm run typecheck`, `npm run lint`, `npm test`, then exercise `/vocabulary/review` and
   `/review/session` on localhost for a meaning card, a listening card, a hint and a wrong
   answer.
4. Check the staged diff for TCF text before committing.

## Left to the builder

The prompt wording, the exact time cap, the reveal layout within the existing card styles,
and the loading state's look.
