# Notebook cards from the tutor and the dictionary: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The learner makes notebook cards on demand from any tutor answer (before or after answering) and from the Library dictionary. Cards carry a fixed topic and live in one `/notebook` page.

**Architecture:** A fixed topic list in code, plus `topic` and `source_document_id` columns on `tcf_notes`. The tutor's automatic proposal becomes a **Make card** button that sends the thread so far to the existing proposal call. A single notebook page groups every card by type and topic. The dictionary creates vocabulary cards from the stored lookup without an AI call. "In notebook" is computed by joining cards on lemma.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching routes), TypeScript, Drizzle ORM + postgres.js, Nebius chat via `getChatAI`, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-03-notebook-cards-design.md`. Read it before any task.

## Global Constraints

- Commit messages are plain conventional commits with **no** `Co-Authored-By` or "Generated with" trailer (CLAUDE.md).
- Tests: only the ones this plan names. No UI or navigation tests, and no extra cases "for coverage". A missing extra test is not a review finding.
- Verification for every task: `npm run typecheck && npm run lint && npm test`. UI tasks also need one look at the changed page on the user's dev server (`http://localhost:3000`, usually already running).
- `DATABASE_URL` is **production**. Ask the user before every command that writes to it: `npm run db:init` and the two scripts in their non-dry mode.
- AI cost: Make card is one `getChatAI("lookup")` call per click. The dictionary card and the saved-word migration make no AI call.
- Errors the user reads go through `UserFacingError` / `userErrorMessage(err, fallback)`, never `err.message`.
- Topic ids (verbatim from spec §6.1): vocabulary `word_meaning`, `fixed_expression`, `multiple_meanings`; grammar `tense_mood`, `verb_forms`, `gender_agreement`, `pronouns`, `articles_prepositions`, `sentence_structure`; hearing `numbers_time`, `sound_alike`, `run_together`, `names`; comprehension `inference`, `detail`, `connectors`, `register_intent`.
- Dictionary card template (spec §5.3): point `<lemma> — <gloss>`; front `What does « <lemma> » mean?` + newline + sentence; back `<gloss>` + newline + `Here: <in_context>`; topic `fixed_expression` if the lemma contains a space, else `word_meaning`.

## Review Focus

1. **Before answering, the card must not leak the key.** The question summary sent to the card writer contains no "Correct:" line and no transcript when `revealed` is false. Tested in Task 2.
2. **A model returns a topic of the wrong type or an unknown id.** The draft keeps its kind and gets `topic: null` instead of being rejected. Tested in Task 2.
3. **A word whose only card was dismissed.** Make card (vocabulary) and Add to notebook revive that card. They never insert a second one. Checked in Tasks 2 and 7 with the dev server.
4. **A guest calls the dictionary action directly.** The server refuses with `FEATURE_LOCKED`, the same as the disabled button. Pinned by the guard-coverage test in Task 7.
5. **A saved word whose card was dismissed during migration.** It is skipped and counted, and never recreated. Shown in the Task 8 dry-run counts.

---

## Part 1: tutor

### Task 1: Topic list and new columns

**Files:**
- Create: `src/lib/tcf/notebook/topics.ts`, `src/lib/tcf/notebook/topics.test.ts`
- Modify: `src/lib/db/schema.ts` (`tcfNotes`, ~line 938)
- Generated: `drizzle/0041_*.sql` via `npm run db:generate`

**Interfaces:**
- Produces:
  - `NOTE_TOPICS: Record<NoteTopic, { kind: TcfNoteKind; label: string; hint: string }>`, in the display order of spec §6.1
  - `type NoteTopic`
  - `topicsForKind(kind: TcfNoteKind): NoteTopic[]`
  - `isTopicForKind(topic: unknown, kind: TcfNoteKind): topic is NoteTopic`
  - `tcfNotes.topic` (`text`, nullable)
  - `tcfNotes.sourceDocumentId` (`text`, nullable, references `documents.id` `on delete set null`)

- [ ] **Step 1: Write the failing test** in `topics.test.ts`:
  - `test("every topic belongs to exactly one kind and ids are unique")` asserts that the four `topicsForKind` lists concatenated have length 17 and equal `Object.keys(NOTE_TOPICS)`.
  - `test("isTopicForKind rejects another kind's topic and unknown ids")` checks `isTopicForKind("tense_mood","grammar") === true`, `isTopicForKind("tense_mood","vocabulary") === false`, `isTopicForKind("vocab","comprehension") === false` and `isTopicForKind(null,"grammar") === false`.
- [ ] **Step 2:** `npm test`, expecting a FAIL (module not found).
- [ ] **Step 3: Implement `topics.ts`.** Use the labels from spec §6.1. Each `hint` is one line telling the card writer and the quiz writer what the topic covers. Example for `tense_mood`: "Which tense or mood a context needs (passé composé vs imparfait, subjunctive, conditional); quiz with a new sentence that needs that choice."
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** Add the two columns to `tcfNotes`, then run `npm run db:generate` and check that the generated SQL has only two `ADD COLUMN` statements and one foreign key. **Ask the user**, then run `npm run db:init`.
- [ ] **Step 6:** Commit `feat(tcf): notebook topic list and topic/source-document columns`.

### Task 2: Make card on the server

**Files:**
- Create: `src/lib/tcf/tutor/card-context.ts`, `src/lib/tcf/tutor/card-context.test.ts`
- Modify:
  - `src/lib/tcf/tutor/schemas.ts`, `schemas.test.ts`
  - `src/lib/ai/tutor.ts` (`PROPOSAL_SYSTEM_PROMPT`, `proposeCard`)
  - `src/lib/actions/tcf-notebook.ts` (`summarizeQuestion` moves out; `proposeTutorCard`, `addTutorCard`)
  - `src/lib/tcf/notebook/queries.ts`

**Interfaces:**
- Consumes: Task 1's `NOTE_TOPICS`, `topicsForKind`, `isTopicForKind`.
- Produces:
  - `summarizeQuestion(q: { questionText: string; options: string[]; answer: number }, revealed: boolean): string` in `card-context.ts`
  - `proposeTutorCard(messageId: string, revealed: boolean): Promise<CardProposalResult>`
  - `CardDraft` gains `topic: NoteTopic | null`
  - `findVocabularyNoteByLemma(userId: string, lemma: string): Promise<{ id: string; point: string; status: TcfNoteStatus } | null>` in `queries.ts`. It matches any status, comparing case-insensitively after NFC normalisation, like `findVocabularyDuplicate`.
  - `proposeCard(input: { thread: TutorTurn[]; questionSummary: string; existing: NoteLine[] }): Promise<Proposal>`

- [ ] **Step 1: Write the failing tests.**
  - In `card-context.test.ts`, `test("the summary hides the key until the learner answers")`: with `revealed: false`, the output contains no `Correct:` and contains `has not answered`. With `true`, it contains `Correct: B` (answer 1).
  - In `schemas.test.ts`, `test("a topic of another kind or unknown id becomes null")` and `test("a valid topic is kept")`. Add `topic` to the `card()` fixture and the expected draft objects of the existing tests, with `topic: null` where none is given.
- [ ] **Step 2:** `npm test` FAILs.
- [ ] **Step 3: Implement.**
  - `card-context.ts`: the not-answered line reads "The learner has not answered yet: the card must not say or hint which option is right."
  - `ProposalSchema.card.topic`: `z.string().nullable()`.
  - `normalizeProposal`: sets `topic` to `isTopicForKind(c.topic, c.kind) ? c.topic : null`.
  - `CardDraftSchema.topic`: a nullable string refined the same way, using a `.superRefine` against `kind`.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5: Prompt and call.** In `PROPOSAL_SYSTEM_PROMPT`, replace the single "Learner asked / Tutor answered" framing with the spec §6.3 rules (a) and (c). Append a topic section generated from `NOTE_TOPICS` (`- <id> (<kind>): <label>. <hint>`), with the instruction "topic must be one of the ids listed for the card's kind". `proposeCard` formats the thread as `Learner: …` / `Tutor: …` lines.
- [ ] **Step 6: Action.**
  - `proposeTutorCard(messageId, revealed)` loads this user's messages for the answer's question with `createdAt <= answer.createdAt`. It keeps the last `THREAD_RESEND_LIMIT` turns and calls `summarizeQuestion(question, revealed)`.
  - Remove the `try/catch` that turns failures into `none`: log, then rethrow. Keep `requireFeature("tcf")` and `assertAiBudget("lookup")` first.
  - `addTutorCard` stores `topic`. In the vocabulary branch, before the `insert`, call `findVocabularyNoteByLemma(user.id, outcome.lemma)`. If it returns a `dismissed` note, set its status to `active`, relink the gap, and return it.
- [ ] **Step 7:** `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 8:** Commit `feat(tcf): make tutor cards from the thread so far, with topics and no key before answering`.

### Task 3: Make card button in the tutor

**Files:**
- Modify: `src/app/tcf/_components/tutor-panel.tsx`, `src/app/tcf/_components/card-draft.tsx`
- Display labels: reuse `NOTE_TOPICS[topic].label`. Add no new label map.

**Interfaces:**
- Consumes: `proposeTutorCard(messageId, revealed)` and `CardDraft.topic` from Task 2.

- [ ] **Step 1: `tutor-panel.tsx`.**
  - Delete the auto `propose(messageId)` after streaming.
  - Every assistant turn with no `point` shows **+ Make card** (`Button size="sm" variant="outline"`). That includes turns loaded by `getTutorThread`, but not the `u-` user turns.
  - Per-turn state is `"idle" | "drafting" | "none" | { error: string }` plus the existing `proposals[id]`. Clicking sets `drafting` (button disabled, label "Drafting…") and calls `proposeTutorCard(t.id, revealed)`.
    - `none` shows "Nothing to save here" in `text-xs text-muted-foreground`, with the button back.
    - On an error, set `userErrorMessage(err, "Couldn't draft a card. Try again.")` in `text-danger`, with the button back.
    - `draft` and `duplicate` render `CardDraft` as today.
  - Update the `revealed` prop comment: the tutor gets no key, and Make card drafts without it.
- [ ] **Step 2: `card-draft.tsx`.** Next to the kind chip, add a topic `<select>` with the options `topicsForKind(draft.kind)` plus "No topic". Style it like a small field, using the `--radius-field` / `Input` classes. Store the choice in `draft.topic`.
- [ ] **Step 3: Verify.** Run `npm run typecheck && npm run lint`. On the dev server, open a drill question, answer nothing, ask about a word, and click Make card. Check that the draft names no option as correct. Then ask "thanks" and check that clicking shows "Nothing to save here". Reload and check that the button is still on unsaved answers.
- [ ] **Step 4:** Commit `feat(tcf): Make card button under every tutor answer`.

### Task 4: Topic-aware review questions

**Files:**
- Modify: `src/lib/ai/tutor.ts` (`generateReviewItems`, `REVIEW_SYSTEM_PROMPT`), `src/lib/actions/tcf-notebook.ts` (`generateNotebookReview` selects `topic`)

**Interfaces:**
- Produces: `generateReviewItems(cards: Array<{ kind; topic: NoteTopic | null; point; front; back }>)`

- [ ] **Step 1:** Each card line gains `Topic: <label>. <hint>` when the topic is set. Add a line to `REVIEW_SYSTEM_PROMPT`: "When a card has a topic, the item must exercise that topic (see its hint)."
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test`. On the dev server, start one notebook review session (`/review` → Notebook cards) and check that the items still load.
- [ ] **Step 3:** Commit `feat(tcf): pass card topics to the review writer`.

### Task 5: Backfill topics on existing cards

**Files:**
- Create: `scripts/backfill-note-topics.ts`
- Modify: `package.json` (add `"notebook:backfill-topics": "tsx scripts/backfill-note-topics.ts"`)

**Interfaces:**
- Consumes: `NOTE_TOPICS`, `topicsForKind`, `isTopicForKind` (Task 1).

- [ ] **Step 1:** Write the script following `scripts/reenrich-vocab.ts`: dotenv first, lazy AI import, and `--dry`.
  - It selects `tcf_notes` rows with a null `topic` and prints counts by kind. `--dry` stops there.
  - Otherwise it sends batches of 20 (`id`, `kind`, `point`, `front`) through `getChatAI("lookup")` with a zod schema `{ items: [{ index, topic }] }`. It writes only topics that pass `isTopicForKind`, and prints `processed / labelled / left null`.
- [ ] **Step 2:** Run `npm run notebook:backfill-topics -- --dry` and paste the counts to the user with the cost (spec §6.6: well under $0.01 per 100 cards). **Wait for the user's yes**, then run it without `--dry` and paste the counts.
- [ ] **Step 3:** Commit `chore(tcf): script to backfill notebook card topics`.

## Part 2: one notebook

### Task 6: The `/notebook` page

**Files:**
- Create: `src/app/(main)/notebook/page.tsx`
- Modify:
  - `src/lib/tcf/notebook/queries.ts` (replace `listNotesBySkill` with `listNotebook`)
  - `src/lib/actions/tcf-notebook.ts` (replace `listNotebookCards` with `getNotebook`)
  - `src/app/(main)/_components/notebook-list.tsx`, `notebook-cards.ts`
  - `src/app/(main)/listening/notebook/page.tsx`, `src/app/(main)/reading/notebook/page.tsx` (become redirects)
  - `src/lib/navigation.ts` (`TOOLS_NAVIGATION`)
  - `src/app/tcf/review/page.tsx:60`, `src/app/(main)/review/page.tsx`, `src/app/(main)/vocabulary/page.tsx` (links)

**Interfaces:**
- Produces:
  - `type NotebookSource = "all" | "listening" | "reading" | "library"`
  - `listNotebook(userId: string, opts: { source: NotebookSource; status: "active" | "dismissed" }): Promise<NotebookListItem[]>`. `"active"` returns `active` **and** `mastered`. All four kinds are included. `NotebookListItem` gains `topic: NoteTopic | null`, `status: TcfNoteStatus`, `sourceDocumentId`, `documentTitle: string | null` (left join `documents`), and `kind: TcfNoteKind` (vocabulary allowed). It drops `unsorted`.
  - `getNotebook(source: NotebookSource, status: "active" | "dismissed")`, a server action with `requireTcfPractice()`, so the existing guard test still holds.
  - Source filters: listening is `source_locator like 'CO-%'`, reading is `like 'CE-%'`, and library is `source_document_id is not null`.

- [ ] **Step 1: Queries and action.**
  - Remove `listNotesBySkill` and `listNotebookCards`. Keep `countActiveNotesBySkill`, because `getNotebookSkillCounts` still uses it.
  - The `documents` left join also requires `documents.user_id = tcf_notes.user_id`, so a title from someone else's document can never show.
- [ ] **Step 2: Page.**
  - `/notebook` reads `source` and `status` from `searchParams`, is gated by `tcfPracticePageGate()` like today's pages, and renders `NotebookList`.
  - `NotebookList` groups by kind in `NOTE_KINDS` order, then by topic in `NOTE_TOPICS` order with null last as "Other". It hides empty groups, sorts newest first within a group, and adds Source and Status filter links.
  - Each row shows a "Mastered" `Chip` for mastered cards, the topic label, and its source. The source is the TCF locator link (existing behaviour), or `Library · <documentTitle>` linking to `/documents/<id>` when the document still exists.
  - The empty-state copy says cards come from the tutor and the dictionary.
- [ ] **Step 3: Redirects and links.**
  - The two per-skill pages become `redirect("/notebook?source=listening")` and `redirect("/notebook?source=reading")`.
  - Add `{ href: "/notebook", label: "Notebook", icon: NotebookPen, matches: within("/notebook") }` to `TOOLS_NAVIGATION` after Vocabulary.
  - Point the `tcf/review` header link at `/notebook?source=<skill>`.
  - Add a "Browse notebook" outline button next to "Browse vocabulary" on the Review page, and a "Notebook" link in the Vocabulary page header.
- [ ] **Step 4: Verify.** Run `npm run typecheck && npm run lint && npm test`. On the dev server, open `/notebook`, check that cards are grouped, that the filters work, and that `/listening/notebook` lands on `/notebook?source=listening`.
- [ ] **Step 5:** Commit `feat(notebook): one notebook page grouped by type and topic`.

### Task 7: Add to notebook in the dictionary

**Files:**
- Create:
  - `src/lib/tcf/notebook/dictionary-card.ts`, `dictionary-card.test.ts`
  - `src/lib/actions/notebook-words.ts` (`"use server"`)
- Modify:
  - `src/lib/access/features.ts` (add `notebook`)
  - `src/lib/actions/vocabulary.ts` (`saveVocabularyWord` → internal `markWordSaved(userId, lemma)`; `getSavedWordsByDocument`, `getAllSavedLemmas` and `getVocabEntries` use the card join)
  - `src/components/word-lookup-popover.tsx`
  - `src/app/(main)/vocabulary/_components/vocab-browser.tsx`
  - `src/lib/actions/tcf-notebook.ts` (`reviveNote` calls the extracted helper below)
  - `src/lib/access/guard-coverage.test.ts`
- Create: `src/lib/tcf/notebook/revive.ts` (`import "server-only"`, not an action, so the guard test's "every export" rule does not apply to it)

**Interfaces:**
- Consumes: `findVocabularyNoteByLemma` (Task 2), `NoteTopic` (Task 1).
- Produces:
  - `dictionaryCard(input: { lemma: string; gloss: string; inContext: string | null; sentence: string | null }): { point: string; front: string; back: string; topic: NoteTopic }`. Lines whose input is null or empty are left out. Point and front are cut to 160 and 400 characters.
  - `addWordToNotebook(input: { lemma: string; documentId: string }): Promise<{ status: "added" | "revived" | "already" }>`
  - `inNotebookLemmas(userId: string, lemmas?: string[]): Promise<Set<string>>`, a plain helper in `src/lib/tcf/notebook/queries.ts` that returns vocabulary cards with status ≠ `dismissed`
  - `VocabEntry.inNotebook: boolean`
  - `reviveNoteForUser(userId: string, noteId: string): Promise<void>` in `revive.ts`, holding today's `reviveNote` body after the auth check
  - `FEATURES.notebook = { guest: false, label: "Notebook cards", memberReason: "Notebook cards are for members." }`

- [ ] **Step 1: Write the failing tests.**
  - `dictionary-card.test.ts`, `test("dictionary card follows the spec template")`: `{ lemma: "décevoir", gloss: "to disappoint", inContext: "let down", sentence: "Le film m'a déçu." }` gives point `décevoir — to disappoint`, front `What does « décevoir » mean?\nLe film m'a déçu.`, back `to disappoint\nHere: let down` and topic `word_meaning`. With lemma `avoir beau`, the topic is `fixed_expression`.
  - In `guard-coverage.test.ts`, add a test that every export of `src/lib/actions/notebook-words.ts` calls `requireFeature("notebook")`, following the `WHOLE_FILES` pattern.
- [ ] **Step 2:** `npm test` FAILs.
- [ ] **Step 3: Implement.**
  - `dictionaryCard`.
  - `FEATURES.notebook`.
  - `addWordToNotebook`:
    - Call `requireFeature("notebook")`, then load the user's `user_vocabulary` row for the lemma (throw if missing: the lookup creates it), then call `markWordSaved`.
    - Use `findVocabularyNoteByLemma` to choose an outcome:
      - active or mastered → `already`
      - dismissed → `reviveNoteForUser` → `revived`
      - none → insert a `vocabulary` card from `dictionaryCard({ lemma, gloss: translation, inContext, sentence: sentenceContext })` → `added`
    - A new card gets `vocabulary_gap_id` (the recognition gap for the lemma, if any), `source_message_id` null, and `source_document_id`. Set `source_document_id` only if that document belongs to the user, otherwise leave it null.
    - Call `revalidatePath("/notebook")` and `revalidatePath("/vocabulary")`.
  - Delete `saveVocabularyWord` once the popover no longer uses it.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5: "In notebook" reads.**
  - `getSavedWordsByDocument` and `getAllSavedLemmas` return lemmas in `inNotebookLemmas`, ignoring `saved_at`.
  - `getVocabEntries` and the detail read add `inNotebook`.
  - `vocab-browser.tsx`: the filter toggle and star use `inNotebook`, and their labels change from "Saved" to "In notebook". Enrichment conditions keep using `saved`.
- [ ] **Step 6: Popover.**
  - The button becomes `+ Add to notebook` / `In notebook` and calls `addWordToNotebook({ lemma, documentId })`. Thread `documentId` from `reader-client.tsx`, where it is in scope.
  - On error, show `userErrorMessage(err, "Couldn't add to notebook. Try again.")` under the button.
  - For guests (`useFeatureLocked("notebook")`), disable the button and show `MembersOnlyNote` with the feature's `memberReason`.
- [ ] **Step 7: Verify.** Run `npm run typecheck && npm run lint && npm test`. On the dev server, open a Library document as a member and add a word. Check that it shows "In notebook", appears on `/notebook?source=library` under Vocabulary › Word meaning, and is marked on `/vocabulary`. Dismiss it on `/notebook`, add it again, and check that the same card is revived.
- [ ] **Step 8:** Commit `feat(notebook): add words to the notebook from the dictionary`.

### Task 8: Move existing saved words in; sample workspace

> **2026-12-03:** the user declined the migration (the notebook starts from zero), and the script was removed. Only the sample-workspace part ships.

**Files:**
- Create: `scripts/migrate-saved-words-to-notebook.ts`
- Modify:
  - `package.json` (`"notebook:migrate-saved-words": "tsx scripts/migrate-saved-words-to-notebook.ts"`)
  - `src/lib/sample-workspace/notebook.ts` (`AuthorNote` and `planSampleNotes` copy `topic`; new `seedSampleWordCards`)
  - `src/lib/sample-workspace/seed.ts`

**Interfaces:**
- Consumes: `dictionaryCard` (Task 7).
- Produces: `seedSampleWordCards(userId: string, now: Date, tx: Dbx): Promise<number>`. For each seeded `user_vocabulary` row with `savedAt`, it inserts one vocabulary card linked to the user's recognition gap for that lemma, if any. It is called after the fixture tables are inserted, regardless of `guestTcfSampleEnabled()` (a deliberate simplification of spec §6.4: the cards cost nothing and keep the reader's "In notebook" marks true).

- [ ] **Step 1: Script.**
  - Use the `reenrich-vocab.ts` header and run inside one transaction. For each `user_vocabulary` row with `saved_at`, look for a vocabulary card for (user, lemma) in any status:
    - active or mastered → `skipped: already carded`
    - dismissed → `skipped: dismissed`
    - none → insert a card from `dictionaryCard` (gap linked, all `source_*` null) → `created`
  - Print `processed / created / skipped dismissed / skipped carded`.
  - `--dry` rolls the transaction back after printing.
- [ ] **Step 2:** Run `npm run notebook:migrate-saved-words -- --dry` and paste the counts to the user. **Wait for their yes**, run it for real, and paste the counts.
- [ ] **Step 3: Sample workspace.** Add `seedSampleWordCards` and call it from `seedSampleWorkspace`, adding its count as `counts.tcf_notes_words`. Then run `npm run sample:check`, which must pass.
- [ ] **Step 4:** Commit `feat(notebook): carry saved words and sample words into the notebook`.

### Task 9: Final check

- [ ] **Step 1:** `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 2:** On the dev server, walk the spec §8 browser list once. Paste the outcome of each line to the user.
- [ ] **Step 3:** `git diff --stat main` and check that no exam content or `data/` files are staged.
