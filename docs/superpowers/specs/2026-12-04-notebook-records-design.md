# Notebook records instead of flashcards: design

Date: 2026-12-04. Follows `2026-12-03-notebook-cards-design.md`, which it partly reverses.

## 1. Intent

The notebook is where the learner keeps what they decided to remember: words from the
dictionary, and points the tutor explained. Today every entry is stored as a flashcard
(`point` / `front` / `back`), and the notebook page shows it as one ("Show answer"). The
learner does not want that. An entry should be a **record** of the thing itself: for a word,
its meanings, examples and common expressions; for a grammar, hearing or comprehension point,
the explanation with examples. Cards and review questions are **generated from the records
later**, not frozen at save time.

The 2026-12-03 intent still holds: the notebook is read mainly by the AI, which writes review
questions from it; a readable notebook is a bonus, and the learner should never have to
reread it to benefit.

The learner also wants **Add to notebook** wherever they look a word up: the companion's
Dictionary tab (typed look-ups) and words selected on TCF pages, besides the Library reader
where it exists today.

## 2. Goals, non-goals, anti-goals

**Goals**

- Every notebook entry, of every kind, is a record: a title (`point`) plus content. No entry
  is stored as front/back.
- A word entry links to its dictionary entry, so its meanings, examples and common phrases
  are read from the dictionary (and improve when the dictionary does), plus the sentence the
  word was met in.
- A tutor entry (Make card) is a title plus an English Markdown explanation with examples.
- The notebook page shows each entry as a record, collapsed to its title.
- Notebook review generates its questions from the records.
- Add to notebook in the Dictionary tab (no source) and on TCF pages (beside the gap marks).

**Non-goals**

- A table of generated cards or cached review items (approach C below). Questions are
  generated per session, as today.
- Word review (`/vocabulary/review`, vocabulary gaps, Leitner), the Vocabulary page and the
  Review page structure. Word entries keep going to word review through their gap.
- The frozen unified review state (`review_*`, `practice_*`).
- Rewriting existing entries with AI. Existing tutor entries keep their old text, joined into
  the body (§6.1); there are few, made since 2026-12-03.

**Anti-goals**

- A flashcard by another name: no "Show answer", no question/answer pair in an entry.
- A copy of the dictionary inside each word entry that goes stale.
- A Make card before answering that gives the answer away (the 2026-12-03 rules stay).
- A deploy where production code reads a column the production database does not have yet.

## 3. Constraints

- `CLAUDE.md` / `AGENTS.md` rules: server actions in `src/lib/actions/`, `UserFacingError` +
  `userErrorMessage`, `getChatAI(bucket)` with `...REASONING`, `assertAiBudget` for AI actions
  that save work, semantic colour tokens, Next.js docs in `node_modules/next/dist/docs/`.
- Migrations are not run by the Vercel build. `npm run db:init` must run against production
  **before** the code that needs the new columns is pushed.
- Old and new deployments overlap for a moment (Vercel switches atomically, but open tabs keep
  old code). The old code writes `front` / `back` as NOT NULL, so this release must not drop
  them or break old writes.
- Tests: only essential pure-helper tests. No UI or navigation tests.
- Upstream cost: Make card stays one chat call. Adding a word makes no chat call except a
  one-time dictionary extras fill for an entry that has none (§6.4).

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Records replace front/back: words link to their dictionary entry; tutor entries are title + Markdown body; review is generated from records | Clean model, "the notebook stores records" is true in the data; needs a migration and changes three screens |
| B | Keep the columns, put the record text into `back`, leave `front` empty | Smallest change, but the data model still says flashcard and every reader has to know the trick |
| C | A as the record store, plus a separate table of generated cards reused across sessions | Closest to "generate cards from the notebook" literally and saves repeat calls, but the most work, and each generation costs under $0.001 today |

The learner chose A. C can be added later on top of A without rework.

## 5. User experience

### 5.1 Make card in the tutor

The flow stays (one call, draft, edit, Add). The button is renamed **+ Add to notebook**, the
same words as in the dictionary, since it no longer makes a card (design call). The draft is now:

- **Title**: one line (`point`), at most 160 characters.
- **Body**: an English Markdown explanation, editable in a textarea, at most 1500 characters.
- Topic select as today. For vocabulary: the lemma, and the sentence it appeared in.

What the body holds, by kind (the prompt asks for this, in English, French kept in French):

- vocabulary: what the word or expression means here, one or two example sentences, and
  common expressions with it when the exchange gave any.
- grammar: the rule, how it is formed, two example sentences, the usual trap.
- hearing: what was hard to catch and general guidance on hearing it (no phoneme-level
  claims, as in the explanation standard), one example.
- comprehension: the strategy, the evidence in this question, when to use it again.

Before the learner answers, the existing rules apply: nothing that ranks, hints at or rules
out an option, nothing about what the text reveals for the question.

### 5.2 Add to notebook in the dictionary

Wherever a dictionary entry card is shown:

| Where | Mark choices |
|---|---|
| Library reader selection | Add to notebook (unchanged) |
| TCF page selection | Mal entendu / Inconnu / À réemployer, then **Add to notebook** |
| Companion Dictionary tab (typed) | **Add to notebook** |

Guests see the existing members-only note for Add to notebook; the TCF gap marks stay open to
guests as today. Outcomes stay visible: added, already in notebook, restored, or an error.

### 5.3 The notebook page

Grouping by kind and topic stays. Each entry is collapsed to one row: title, source, Dismiss.
Clicking the row expands the record (no "Show answer"):

```
décevoir — to disappoint                         from TCF · Listening T2 Q2   [Dismiss]
  ▾ décevoir /de.sə.vwaʁ/ · verb
    1. to disappoint   2. to deceive
    Examples   Le film m'a vraiment déçu. / Je ne veux pas te décevoir.
    Phrases    être déçu par qqch
    Met in     « Le film m'a vraiment déçu. »
    Note       (tutor explanation, if the entry came from Make card)
```

```
Conditional j'aimerais for polite wishes                 from Tutor   [Dismiss]
  ▾ (body rendered as Markdown)
```

### 5.4 Review

Word entries: unchanged (word review through their gap). Notebook review (grammar, hearing,
comprehension): the quiz writer reads title + body. When no question could be generated, the
fallback shows the title as a recall prompt ("Do you remember: <title>?"), then reveals the
body, then the learner grades themselves, as the front/back fallback does today.

## 6. Design

### 6.1 Data model (`tcf_notes`)

Added, nullable:

- `body text`: the Markdown record for tutor entries; for dictionary-added words, null.
- `dictionary_entry_id uuid` → `dictionary_entries.id`, `on delete set null`.
- `sentence text`: the sentence a word was met in (until now it was folded into `front`).

Changed: `front` and `back` become nullable and are no longer written by new code. They are
dropped in a later release, once no deployment that writes them can still be running.

Migration backfill (SQL in the same migration, idempotent):

- Every existing row: `body = front || E'\n\n' || back` where `body is null`.

A separate script (dry run in a rolled-back transaction first, with counts) fills
`dictionary_entry_id` for existing vocabulary rows by lemma, and for dictionary-made rows
(`source_message_id is null`) clears the generated body (it only restated the gloss) and moves
the sentence out of `front` into `sentence`. Rows it cannot resolve keep their body.

### 6.2 Make card: server

- `ProposalSchema` card: `point`, `body`, `lemma`, `sentence`, `by_ear`, `comprehension_tag`,
  `topic` (no `front` / `back`). Normalisation trims and caps lengths as today.
- `PROPOSAL_SYSTEM_PROMPT`: replace the "Card fields" part with §5.1's record contents. The
  English-only rule from `15be085` stays.
- Saving a vocabulary record resolves `dictionary_entry_id` from the lemma with the existing
  dictionary lookup (first entry whose lemma matches; none is fine).
- `card-draft.tsx`: title input + body textarea instead of front/back.

### 6.3 Add to notebook: server

- `markChoices`: `reading` → `["save"]`; `tcf` → existing gap marks plus `"save"` last;
  no source → `["save"]`.
- `markDictionaryWord` accepts `source: null` only with `kind: "save"`. With no source it
  skips `assertLookupSource` and the occurrence; it still writes the learner's vocabulary row
  and the recognition gap, so the word reaches word review.
- `addWordCardForUser` becomes `addWordRecordForUser(userId, entryId, lemma, sentence,
  source)`: same duplicate / revive rules by lemma; inserts `kind: "vocabulary"`,
  `dictionary_entry_id`, `sentence`, `point: "<lemma> — <first gloss>"`, `body: null`,
  `source_question_id` for TCF or `source_document_id` for the reader. `dictionary-card.ts`
  is replaced by a small pure `wordRecordTitle()`.

### 6.4 Examples and phrases for word records

A word record shows the entry's `ai_extras` (examples, collocations). When the entry has none
yet, adding it to the notebook starts `fillEntryExtras(entryId)` after the response (`after()`),
as saving already starts enrichment. Extras are shared by all users, so each entry is filled
at most once. Cost: one small chat call per entry that has never been filled (DeepSeek Flash,
well under $0.001). Until it lands, the record shows senses and dictionary examples only.

### 6.5 Notebook page

`notebook-list.tsx` loads, for word entries, their dictionary entry (one `entriesByIds` call
for the page) and renders §5.3. Tutor entries render `body` with `TcfMarkdown`. Legacy rows
without a resolvable entry render their body.

### 6.6 Review

`generateReviewItems` takes `{ kind, topic, point, body }` and the prompt's card block becomes
`Title:` / `Record:`. `NotebookReviewRunner`'s fallback uses title then body (§5.4).

### 6.7 Sample workspace

`src/lib/sample-workspace/fixtures/workspace.json` and `notebook.ts` move from front/back to
body (and `sentence` / lemma for words). `npm run sample:check` must pass before deploy.

## 7. Error handling

- Make card and Add to notebook keep their visible outcomes and `UserFacingError` messages.
- A failed extras fill is logged and leaves the record without AI examples; it does not fail
  the add.
- A word record whose dictionary entry was deleted (`set null`) shows its title and sentence.

## 8. Verification

- `npm run typecheck && npm run lint && npm test`.
- Migration and backfill script: rolled-back dry run against production with counts
  (rows processed / body filled / entry resolved / unresolved), shown to the learner, then the
  real run.
- Real runs with counts: Make card on three threads (French, Chinese, English; one before
  answering) showing title and body; Add to notebook from the reader, a TCF page and the
  Dictionary tab, each shown on the notebook page; one notebook review session with generated
  questions and one forced fallback.
- Deploy order: `npm run db:init` against production, then push.

## 9. Build order

1. Migration (columns + body backfill) and schema; run locally.
2. Make card: schema, prompt, draft UI, save path.
3. Add to notebook: `markChoices`, `markDictionaryWord`, `addWordRecordForUser`, extras fill.
4. Notebook page records; review generation and fallback.
5. Sample workspace; backfill script for existing vocabulary rows.
6. Verification (§8), `db:init` on production, push.
7. Later release: drop `front` / `back`.

## 10. Left to the builder

- Exact Markdown layout of the word record and spacing, following `notebook-list.tsx`.
- The backfill script's name and location, following `scripts/` conventions.
- Whether the title row shows a short preview line under it.
- The selection toolbar's quick marks on TCF pages gain Add to notebook through `markChoices`;
  keep its existing members-only filter.
