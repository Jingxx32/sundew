# Notebook cards from the tutor and the dictionary: design

Date: 2026-12-03
Status: approved 2026-12-03
Builds on: `2026-11-23-tcf-tutor-notebook-design.md` (tutor chat and notebook)

## 1. Intent

The learner uses the TCF tutor when they do not understand something in a question. Once it
is clear, they want to keep what they learned as a notebook card. Today that fails without
explanation. A card is proposed automatically after each tutor answer, but only once the
question is answered (`tutor-panel.tsx`, `if (revealed) propose(...)`). It is drafted from
the latest question-and-answer pair only, its failures are silent (`.catch(() => {})`,
`return { type: "none" }`), and it is lost on reload. The learner asked a question, saw
nothing, and could not tell why.

The learner wants to **choose** when something becomes a card, at any time, and wants the
notebook to be **the one place** where everything they decide to keep lives, including
words saved from the dictionary.

The notebook is read mainly by the AI, not by the learner. The learner does not like
rereading notes. The notebook exists so the AI can write review questions and quizzes from
it. A notebook the learner *can* read is a bonus. Therefore cards carry a **topic** from a
fixed list, so the notebook is organised and the quiz writer knows what kind of question to
write.

## 2. Goals, non-goals, anti-goals

**Goals**

- Every tutor answer has a **Make card** button, before and after answering the question.
- Clicking it drafts one card from the conversation up to that answer. The AI folds
  follow-up questions about the same point into that one card.
- Every card has a **topic** from a fixed list of about 20 (§6.1), shown in the notebook and
  passed to the quiz writer.
- One **Notebook** page, grouped by type and topic, replaces the two per-skill notebooks.
- The Library reader's word lookup gets **Add to notebook** in place of **Save to
  vocabulary**. It makes a vocabulary card.
- Word quizzes stay: vocabulary cards keep going to the existing word review.

**Non-goals**

- Writing mistakes, the writing error profile (`errors`, `buildLearnerProfile`) and the
  error taxonomy. Cards and writing mistakes stay separate.
- Card buttons anywhere other than the tutor and the Library dictionary.
- Changing word review (`/vocabulary/review`, vocabulary gaps, Leitner) or the Review page.
- The frozen unified review state (`review_*`, `practice_*`). Do not touch it.

**Anti-goals** (failures even if everything technically works)

- A click that produces nothing visible. Every outcome shows: a draft, "already in
  notebook", "nothing to save here", or an error.
- A card made before answering that reveals the answer.
- A second place to file words. The Vocabulary page is history, not a list the learner
  maintains.
- Asking the learner to reread the notebook in order to benefit from it.

## 3. Constraints

- Project rules in `CLAUDE.md` / `AGENTS.md`: the Next.js docs in `node_modules/next/dist/docs/`,
  server actions in `src/lib/actions/`, `UserFacingError` + `userErrorMessage`,
  `assertAiBudget` for AI actions that save work (and its listing test), and
  `getChatAI(bucket)` with `...REASONING`.
- New columns follow the "new table" conventions where they apply; `tcf_notes` already has
  `user_id`, so account deletion is unaffected.
- Tests: only essential ones (pure helpers such as proposal normalisation). No UI or
  navigation tests.
- One card per tutor answer: `tcf_notes` has a unique index on
  `(user_id, source_message_id)`, which also makes a repeated Save idempotent.
- Upstream cost: every Make card click is one chat call in the `lookup` bucket and counts
  toward the member's daily AI limit. The dictionary card needs **no** AI call.

## 4. Approaches considered

**How a tutor exchange becomes a card**

| | Approach | Trade-off |
|---|---|---|
| A | Automatic proposal after every answer (today) | No click, but the learner cannot control it or see why nothing appeared; one call per answer whether wanted or not |
| B | One "Make cards" button for the whole chat, several drafts at once | Captures the final understanding, but drafts several cards at once and places the button far from the answer the learner cares about |
| **C (chosen)** | A **Make card** button under each answer; the AI reads the chat up to that answer and folds follow-ups into one card | The learner chooses; follow-ups still land in one card; fewer calls than A |

The learner chose C. This reverses the 2026-11-23 design, which rejected a button because
"the learner has to remember to press it". The learner now prefers control.

**Where the words the learner keeps live**

| | Approach | Trade-off |
|---|---|---|
| A | One notebook; the Vocabulary page is retired | Truly one place, but retires a page, moves navigation and loses the lookup history |
| **B (chosen)** | One notebook for what the learner keeps; the Vocabulary page stays as lookup history | One place for chosen items, history kept, word review untouched; a second page remains, but only as history |
| C | Words stay on the Vocabulary page; the notebook holds only non-word points | Smallest change, but two places to file things |

The learner chose B.

## 5. User experience

### 5.1 Make card in the tutor

```
  Pourquoi « bien que » + subjonctif ?
  ┌──────────────────────────────────────────┐
  │ (tutor answer, Markdown)                 │
  └──────────────────────────────────────────┘
  [ + Make card ]
```

- **Make card** appears under every tutor answer that has no card yet, including answers
  from a reloaded thread. An answer that already has a card shows
  `Added to notebook · <point>`, as today.
- Clicking it disables the button and shows "Drafting…". One of four results then appears
  in place of the button:
  - **Draft:** the existing draft editor (`card-draft.tsx`) with a type chip and a **topic
    chip**. Point, front and back are editable, and the topic can be changed from a select
    limited to the card's type. Actions: Add / Edit / Dismiss.
  - **Already in notebook · <point>** with **Review again**, as today's duplicate notice.
  - **Nothing to save here:** for exchanges that taught nothing testable ("thanks",
    "repeat"). The button returns, so the learner can try again after a follow-up.
  - **An error message** (`userErrorMessage`): for budget exhaustion and model failure.
    The button returns.
- **Before answering**, the card writer receives no answer key, no transcript and no
  explanation, under the same rule as the tutor (`questionBlock`'s `revealed` branch). The
  card can teach a word, a grammar point or how to read the question, but it never says
  which option is right. A card made before answering is not rewritten after answering.
- The automatic proposal after every answer is removed.
- The draft lives in component state, as today. Leaving the page before saving discards
  it. The button is then back, so nothing is lost but the draft.

### 5.2 One notebook page

A single `/notebook` page replaces `/listening/notebook` and `/reading/notebook`. Those two
routes redirect to `/notebook?source=listening` and `/notebook?source=reading`.

```
Notebook                                   Source: All · Listening · Reading · Library
                                           Status: Active · Dismissed
Vocabulary
  Word meaning (12)         décevoir — to disappoint        Library · Le Monde article
  Fixed expression (3)      avoir beau — however much…      CO-T3-Q12
Grammar
  Tense & mood (5)          bien que + subjunctive          CE-T7-Q4
  …
Hearing
  Numbers / time / dates (2) …
Comprehension
  Inference (4)             …
```

- Sections follow the four types and then their topics, in the fixed order of §6.1. Empty
  topics are hidden. Within a topic, cards are newest first.
- Each row shows the point, its source (TCF locator such as `CE-T7-Q4`, or `Library`) and
  expands to front and back. Dismiss and revive work as today.
- Cards with no topic (not yet backfilled) appear under their type as "Other".
- **Mastered cards show (design call).** The default view lists active and mastered cards,
  with mastered ones marked by a small "Mastered" chip. Dismissed cards stay behind the
  Dismissed filter. Otherwise "Already in notebook · <point>" could name a card the learner
  cannot find.
- **How to get there (design call).** Notebook joins the header's Tools menu
  (`TOOLS_NAVIGATION`), next to Vocabulary. No skill tab lights up on `/notebook`. The
  Review page and the Vocabulary page also link to it.
- Links that pointed at the per-skill notebooks (`tcf/review/page.tsx`, the status links in
  `notebook-list.tsx`) point at `/notebook` with the matching `source`.

### 5.3 Add to notebook in the dictionary

In the Library reader's word popover (`word-lookup-popover.tsx`), **+ Save to vocabulary**
becomes **+ Add to notebook**, and **Saved** becomes **In notebook**.

Clicking it does what Save did (sets `user_vocabulary.saved_at` and starts enrichment), and
also creates a **vocabulary card** built from the lookup already on screen. It makes no AI
call:

- point: `<lemma> — <lemma_translation>`
- front: `What does « <lemma> » mean?` followed by the sentence it was found in
- back: `<lemma_translation>`; then `Here: <in_context>`
- topic: `fixed_expression` if the lemma contains a space, otherwise `word_meaning`
- linked to the recognition gap the lookup already created (`vocabulary_gap_id`), so word
  review is unchanged

If the word already has an active vocabulary card, the button already reads **In notebook**.
If it has only a dismissed one, the click revives that card instead of adding a second one.
This needs a lemma lookup that includes dismissed cards. `listNoteLines` skips them, so it
cannot be reused as is.

### 5.4 Guests (the learner's decision)

Guests cannot create cards, which keeps the 2026-11-28 rule. Both buttons are members-only:

- The tutor stays locked for guests, as today.
- In the dictionary popover, guests see **+ Add to notebook** disabled, with the usual
  members-only note (`MembersOnlyNote` / `useFeatureLocked` pattern). Guests therefore can
  no longer save words. Today they can, because `saveVocabularyWord` only requires a
  signed-in user. The server action enforces the same rule as the button.
- `/notebook` keeps today's access (`tcfPracticePageGate`). Guests see their seeded sample
  cards there. Dismiss and revive keep their current guards.

### 5.5 Vocabulary page

It stays as the automatic history of every word looked up. Its "saved" filter and marker
become **In notebook**, and are computed from the cards (§6.4).

### 5.6 Review

Unchanged. Vocabulary cards (tutor or dictionary) are practised in word review through
their gap. Grammar, hearing and comprehension cards come only from the tutor, so they
always have a TCF locator and keep their Listening / Reading queues on the Review page.

## 6. Design

### 6.1 Topics

Store a fixed list in code (`src/lib/tcf/notebook/topics.ts`), like `COMPREHENSION_TAGS`:
for each topic an id, its type, a label and a one-line prompt hint for the card writer and
the quiz writer.

| Type | Topics (id: label) |
|---|---|
| vocabulary | `word_meaning`: Word meaning · `fixed_expression`: Fixed expression · `multiple_meanings`: Same word, different meaning |
| grammar | `tense_mood`: Tense & mood · `verb_forms`: Verb forms · `gender_agreement`: Gender & agreement · `pronouns`: Pronouns (y, en, qui/que…) · `articles_prepositions`: Articles & prepositions · `sentence_structure`: Sentence structure (negation, inversion, passive) |
| hearing | `numbers_time`: Numbers / time / dates · `sound_alike`: Sounds-alike words · `run_together`: Run-together speech · `names`: Names |
| comprehension | `inference`: Inference / implied meaning · `detail`: Detail lookup · `connectors`: Logical connectors · `register_intent`: Register / speaker intent |

**Comprehension topics are four, not seven (design call).** Three of the seven
`COMPREHENSION_TAGS` overlap other types. `vocab` is a vocabulary card, `syntax` is
grammar's `sentence_structure`, and `numbers_time` is a hearing topic. Topic ids are unique
across types, so a topic always names one type. `comprehension_tag` stays a separate field
with all seven tags. It records what the *question* tested, on any card kind, and feeds the
tutor's notebook context as today.

**Gender sits under grammar, not vocabulary (design call).** Vocabulary cards are practised
in word review, which tests meaning. A question such as "why *la* here?" needs a quiz that
tests gender, and only the notebook quiz writer produces one.

The list is kept short on purpose: more topics mean more wrong labels. Do not add topics
without considering labelling accuracy, the same rule as the error taxonomy.

### 6.2 Data model

- `tcf_notes.topic`: `text`, nullable. Validated against the topic list in code, not with
  a DB enum, so the list can change without a migration. It must match the card's `kind`.
- Library cards: `source_question_id`, `source_locator` and `source_message_id` stay null.
  To show "Library · <document title>", add `source_document_id` (`text`, references
  `documents.id`, `on delete set null`).
- `comprehension_tag` stays as it is. It records what the question tested and feeds the
  tutor's notebook context.
- One migration via `npm run db:generate`.

### 6.3 Make card: server

`proposeTutorCard(messageId, revealed)` changes:

- **Input:** the thread up to and including `messageId` (same owner, same question, ordered
  by time, capped at `THREAD_RESEND_LIMIT` turns), instead of only the last user message.
- **Question summary:** with `revealed`, as today (question, options, correct letter).
  Without it: question and options only, plus a line that the learner has not answered and
  the card must not say or hint which option is right. The client passes `revealed`, as
  `/api/tcf/tutor` already does. A learner who lies about it only reveals the answer to
  themselves.
- **Prompt:** `PROPOSAL_SYSTEM_PROMPT` gains (a) "the card is about the point the learner
  was trying to understand across the whole exchange, as it stood after the last answer;
  fold follow-ups about the same point into one card", (b) the topic list for the card's
  kind, and (c) the not-answered rule. The output schema gains `topic`.
- **Result:** the existing `CardProposalResult`, with `topic` on the draft. A model or
  network failure **throws** a `UserFacingError` instead of returning `none`, so the client
  can show it. `none` stays reserved for "nothing testable".
- Budget: keep `assertAiBudget("lookup")` at the top.

`addTutorCard` saves `topic`. When the only earlier card for a word is dismissed, it revives
that card instead of inserting a second one, the same as §5.3.

Client (`tutor-panel.tsx`): remove the automatic `propose` after streaming. Render the Make
card button and its four outcomes per assistant turn.

### 6.4 "In notebook" is computed from cards (design call)

A word is **in the notebook** when it has a vocabulary card whose status is not
`dismissed`. This is computed by joining `tcf_notes` on lemma. It is **not** stored in
`saved_at`, so dismissing and reviving need no bookkeeping, and no stored timestamp is ever
cleared.

- Everything that reads "saved" to mean "kept" switches to the card join: the popover's
  `savedLemmas` (`getSavedWordsByDocument`, `getAllSavedLemmas`) and the Vocabulary page's
  saved filter and marker.
- `saved_at` keeps only its other job: Add to notebook still sets it, and it still triggers
  enrichment. Tutor vocabulary cards do not touch it.
- **Dropped on 2026-12-03:** the learner chose to start the notebook from zero, so existing saved words are not moved in.
  The original plan was a **one-time migration** for existing data: for every `user_vocabulary` row with
  `saved_at` and **no** vocabulary card for its lemma, in any status, create a vocabulary
  card from the stored `translation` / `in_context` / `sentence_context`, using §5.3's
  template. A word with only a dismissed card is skipped, because the learner's dismissal
  stands. This makes no AI call. It runs as a script, first in a rolled-back transaction
  with counts printed (processed / created / skipped as dismissed / skipped as already
  carded).
- The sample workspace (`src/lib/sample-workspace/`) seeds matching vocabulary cards for
  its saved words, so guests see them as "In notebook". `npm run sample:check` must still
  pass. Where `seedSampleNotebook` is skipped (`GUEST_TCF_SAMPLE_ENABLED=false`), these
  vocabulary cards are skipped with it. That is acceptable because guests cannot open
  `/notebook` in that case either.

### 6.5 Quiz writer

`generateReviewItems` receives each card's `topic` and its prompt hint. Example: for
`tense_mood`, the new sentence needs a choice of tense or mood, not a question about the
rule. For `numbers_time`, the spoken sentence contains a number. No other change to review.

### 6.6 Backfilling topics on existing cards

A one-time script labels existing cards whose `topic` is null with one batched AI call per
20 cards (point + front + kind in, topic id out, validated against the kind). Cards it
cannot label stay null and show as "Other".

**Cost:** about 20 cards per call with roughly 1.5k tokens in and 300 out, on the default
DeepSeek Flash model. That is well under $0.01 per 100 cards. Before running it, print the
card count and confirm with the learner.

### 6.7 Cost of Make card

One call per click, with about 1–3k input tokens (question, up to 12 turns, existing card
lines) and about 300 output tokens. That is under $0.001 per click. It replaces today's call
after **every** tutor answer, so total spend goes down.

## 7. Error handling

| Case | Behaviour |
|---|---|
| Daily AI limit reached | "You've reached today's AI limit" (existing `UserFacingError`); button returns |
| Model or network failure | "Couldn't draft a card. Try again."; button returns |
| Nothing testable | "Nothing to save here"; button returns |
| Duplicate | "Already in notebook · <point>" with Review again |
| Save fails | Error inside the draft editor; draft kept (as today) |
| Dictionary add fails | Error text in the popover; button returns |

## 8. Verification

- `npm run typecheck && npm run lint && npm test`.
- In the browser (localhost):
  - Before answering, ask about a word, click Make card, and check that the draft never
    names the right option.
  - Ask a follow-up, click Make card on the follow-up, and check that there is one card
    covering both turns.
  - "thanks" → Make card shows "Nothing to save here".
  - Reload, and check that saved cards show `Added to notebook` and unsaved answers show
    the button.
  - Library reader → Add to notebook, and check that the card appears under Vocabulary ›
    Word meaning on `/notebook` and that the word shows "In notebook" on the Vocabulary
    page.
  - `/listening/notebook` redirects to `/notebook?source=listening`.
- Migration and backfill: a rolled-back dry run with counts (processed / created / skipped),
  then the real run with counts pasted.

## 9. Build order

1. **Part 1, tutor:** topics list, `topic` column, Make card button and server changes,
   quiz-writer hint, topic backfill.
2. **Part 2, one notebook:** `/notebook` page and redirects, dictionary **Add to notebook**,
   "saved = in notebook", saved-word migration, sample workspace.

Part 1 is usable on its own: cards land in the existing per-skill notebooks with topics.

## 10. Left to the builder

- Exact copy, spacing and component split, following the neighbouring components in
  `src/app/tcf/_components/` and `src/app/(main)/_components/`.
- Whether the notebook page's filters are links or a small client component.
- The script names for the migration and the backfill, following `scripts/` conventions.
