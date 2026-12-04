# Notebook Records Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store every notebook entry as a record (word → dictionary entry + sentence; tutor point → title + Markdown body) instead of a front/back flashcard, and offer Add to notebook in the Dictionary tab and on TCF pages.

**Architecture:** One additive migration on `tcf_notes` (`body`, `dictionary_entry_id`, `sentence`; `front`/`back` become nullable and stop being written). Make card drafts title + body; dictionary saves link the entry. The notebook page renders records; notebook review feeds title + body to the quiz writer.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before touching framework APIs), Drizzle + postgres.js, Zod structured output via `getChatAI`, `node:test` via `npm test`.

**Spec:** `docs/superpowers/specs/2026-12-04-notebook-records-design.md`

## Global Constraints

- Work on branch `feat/notebook-records`; merge to `main` only when the user says so.
- Commits: conventional messages, **no `Co-Authored-By` or "Generated with" trailers** (CLAUDE.md).
- `.env`'s `DATABASE_URL` is **production**. `npm run db:init`, the backfill script with `--apply`, and any write through the dev server touch production: ask the user before each.
- Card / record text the AI writes is English; French words, examples and quotes stay French (commit `15be085`).
- Limits: `point` ≤ 160 chars, `body` ≤ 1500 chars, `sentence` ≤ 500 chars, lemma ≤ 80.
- Only essential pure-helper tests; no UI or navigation tests.
- Errors users read: `UserFacingError` / `userErrorMessage(err, fallback)`; never `err.message` in client code.
- Semantic colour tokens only; follow the spacing and composition of neighbouring components.
- Verification per task: `npm run typecheck && npm run lint && npm test`.

## Review Focus

1. **A deployment still running old code** writes `front`/`back` and never reads `body` → must keep working (columns stay, become nullable). Pinned by Task 1's migration shape.
2. **A word with no dictionary entry** (tutor lemma with no match, or a deleted entry) → the record shows title, sentence and body, never a blank row. Pinned in Task 5's `wordRecordView` test.
3. **A guest on a TCF page** → sees the gap marks but no Add to notebook (toolbar and entry menu); the Dictionary tab shows the members-only note. Pinned by Task 4's `markChoices` test with `notebookLocked`.
4. **An English word typed in the Dictionary tab** ("disappoint" → décevoir) → the saved surface and alias are the French lemma, never the English query. Pinned by Task 4's `saveSurface` test.
5. **A model body over 1500 chars** → the draft keeps the first 1500 chars instead of collapsing to "Nothing to save here". Pinned by Task 3's normalisation test.

---

### Task 1: Migration and schema

**Files:**
- Modify: `src/lib/db/schema.ts` (`tcfNotes`, ~line 939)
- Create: `drizzle/0045_notebook_records.sql` (generated, then the backfill appended), `drizzle/meta/*` (generated)
- Modify: `src/lib/actions/tcf-notebook.ts` (`generateNotebookReview` mapping), `src/lib/tcf/notebook/queries.ts` (types only)

**Interfaces:**
- Produces: `tcfNotes.body: text | null`, `tcfNotes.dictionaryEntryId: uuid | null` → `dictionary_entries.id` on delete set null, `tcfNotes.sentence: text | null`; `front` / `back` nullable.

- [ ] **Step 1:** In `tcfNotes`, add `body: text("body")`, `dictionaryEntryId: uuid("dictionary_entry_id").references(() => dictionaryEntries.id, { onDelete: "set null" })`, `sentence: text("sentence")`, and drop `.notNull()` from `front` / `back`. Doc comments: body = "The record: Markdown explanation (tutor) or the learner's note; null for a plain dictionary word"; front/back = "Legacy flashcard text; no longer written. Dropped in a later release." `dictionaryEntries` is declared after `tcfNotes`; the thunk handles the order.
- [ ] **Step 2:** `npm run db:generate`. Expected: one new file `drizzle/0045_*.sql` with three `ADD COLUMN`, one FK, two `DROP NOT NULL`. Rename it to `0045_notebook_records.sql` and fix the tag in `drizzle/meta/_journal.json`.
- [ ] **Step 3:** Append to the SQL (after a `--> statement-breakpoint`):
  `UPDATE "tcf_notes" SET "body" = concat_ws(E'\n\n', "front", "back") WHERE "body" IS NULL;`
- [ ] **Step 4:** Make typecheck pass with the smallest change: in `generateNotebookReview` map `front: n.front ?? ""`, `back: n.back ?? ""`, and widen `NotebookReviewCard` / `NotebookListItem` `front`/`back` to `string | null`. (Task 5 removes these.) Run `npm run typecheck && npm run lint && npm test` → pass.
- [ ] **Step 5: Ask the user**, then `npm run db:init` (production). Then read back, read-only: `tcf_notes` columns include `body, dictionary_entry_id, sentence`, and `count(*) where body is null` = 0. Paste the output.
- [ ] **Step 6:** Commit `feat(notebook): body, dictionary entry and sentence columns for notebook records`.

### Task 2: Word record helpers

**Files:**
- Create: `src/lib/tcf/notebook/word-record.ts`, `src/lib/tcf/notebook/word-record.test.ts`
- Modify: `src/lib/dictionary/lookup.ts`

**Interfaces:**
- Produces: `wordRecordTitle(lemma: string, gloss: string): string`, `wordRecordTopic(lemma: string): NoteTopic` (pure); `entryIdsForLemmas(lemmas: string[], dbx?: Dbx): Promise<Map<string, string>>` in `lookup.ts` (lowercased NFC lemma → entry id, highest `tcfQuestionCount` wins).

- [ ] **Step 1: Write the failing tests** in `word-record.test.ts`:
  ```ts
  assert.equal(wordRecordTitle("décevoir", "to disappoint"), "décevoir — to disappoint");
  assert.equal(wordRecordTitle("décevoir", "  "), "décevoir");
  assert.equal(wordRecordTitle("x", "y".repeat(300)).length, 160);
  assert.equal(wordRecordTopic("avoir beau"), "fixed_expression");
  assert.equal(wordRecordTopic("décevoir"), "word_meaning");
  ```
- [ ] **Step 2:** `npx tsx --test src/lib/tcf/notebook/word-record.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement both in `word-record.ts` (trimmed; empty gloss → lemma alone; cap 160). Implement `entryIdsForLemmas` (one `select id, lemma from dictionary_entries where lower(lemma) in (...) order by tcf_question_count desc`, first per key). `Dbx` is the type in `src/lib/account/delete.ts`.
- [ ] **Step 4:** Test passes; typecheck, lint, test pass. `dictionary-card.ts` stays until Task 6 deletes it (its last caller, the sample workspace, moves there).
- [ ] **Step 5:** Commit `feat(notebook): word record title and lemma-to-entry lookup`.

### Task 3: Make card drafts a record

**Files:**
- Modify: `src/lib/tcf/tutor/schemas.ts`, `src/lib/tcf/tutor/schemas.test.ts`, `src/lib/ai/tutor.ts` (`PROPOSAL_SYSTEM_PROMPT`), `src/lib/actions/tcf-notebook.ts` (`addTutorCard`), `src/app/tcf/_components/card-draft.tsx`, `src/app/tcf/_components/tutor-panel.tsx` (`MakeCard` label)

**Interfaces:**
- Consumes: `entryIdsForLemmas` (Task 2).
- Produces: `ProposalSchema.card` = `{ kind, comprehension_tag, point, body, lemma, by_ear, sentence, topic }`; `CardDraft` = `{ kind, point, body, lemma, byEar, comprehensionTag, sentence, topic }` (no front/back).

- [ ] **Step 1: Update tests** in `schemas.test.ts`: the `card()` fixture uses `body: "**se débrouiller**: to manage on one's own.\n\n- Il se débrouille très bien."` instead of front/back; add
  ```ts
  test("a long body is cut to 1500 characters, not dropped", () => {
    const out = normalizeProposal(proposal({ card: card({ body: "a".repeat(2000) }) }), existing);
    assert.equal(out.type, "draft");
    if (out.type === "draft") assert.equal(out.draft.body.length, 1500);
  });
  test("an empty body is none", () => {
    assert.deepEqual(normalizeProposal(proposal({ card: card({ body: "  " }) }), existing), { type: "none" });
  });
  ```
- [ ] **Step 2:** `npx tsx --test src/lib/tcf/tutor/schemas.test.ts` → FAIL.
- [ ] **Step 3:** Schemas: replace `front`/`back` with `body` (`ProposalSchema`: `z.string()`; `CardDraftSchema`: `z.string().min(1).max(1500)`); `normalizeProposal` sets `body: (clean(c.body) ?? "").slice(0, 1500)`. Tests pass.
- [ ] **Step 4:** Prompt: in `PROPOSAL_SYSTEM_PROMPT` replace the `front` / `back` field lines with `body`, and add the per-kind contents from spec §5.1 verbatim in substance (vocabulary: meaning here, one or two examples, common expressions if any; grammar: rule, formation, two examples, usual trap; hearing: what was hard to catch and general guidance, no phoneme-level claims, one example; comprehension: the strategy, the evidence in this question, when to use it again). Body is Markdown, at most 1500 characters. Change "notebook card" wording to "notebook record" where it describes the output; keep the before-answer and English rules unchanged.
- [ ] **Step 5:** `addTutorCard`: insert `body: card.body`, `sentence: card.kind === "vocabulary" ? card.sentence : null`, and for vocabulary `dictionaryEntryId` from `entryIdsForLemmas([lemma])`; no `front` / `back`. Replace `card.sentence ?? card.front` with `card.sentence ?? card.point`.
- [ ] **Step 6:** `card-draft.tsx`: replace the two Front/Back textareas with one `Textarea` `aria-label="Note"`, `maxLength={1500}`, `className="min-h-[120px]"`, shown when editing; Add is disabled when `!draft.point.trim() || !draft.body.trim()`. `tutor-panel.tsx`: the `MakeCard` button reads `"+ Add to notebook"` (busy: `"Drafting…"`).
- [ ] **Step 7: Real run.** With a scratchpad script calling `proposeCard` on three threads (French ask/answer, Chinese ask/answer, English ask + French answer about « j'aimerais »; one with "The learner has not answered yet" in the question context), print `result`, `point`, `body`. Expected: three drafts, English bodies with French examples, the unanswered one naming no option. Paste the output. Cost: 3 calls, under $0.001.
- [ ] **Step 8:** typecheck, lint, test → pass. Commit `feat(notebook): Make card drafts a record with an English note`.

### Task 4: Add to notebook from every dictionary

**Files:**
- Modify: `src/components/dictionary/selection.ts`, `src/components/dictionary/selection.test.ts`, `src/lib/actions/dictionary.ts` (`markDictionaryWord`), `src/lib/tcf/notebook/add-word.ts`, `src/components/dictionary/entry-card.tsx`, `src/components/companion/companion-provider.tsx`, `src/components/companion/companion-panel.tsx` (only if `NO_SOURCE` typing needs it)

**Interfaces:**
- Consumes: `wordRecordTitle`, `wordRecordTopic`, `entryIdsForLemmas` (Task 2).
- Produces: `markChoices(attr: DictSourceAttr, opts?: { notebookLocked?: boolean }): MarkKind[]`; `saveSurface(word: string, entryLemma: string, source: LookupSource | null): string`; `markDictionaryWord({ entryId, surface, sentenceContext, source: LookupSource | null, kind })`; `addWordRecordForUser(userId: string, input: { lemma: string; entryId: string; sentence: string | null; source: LookupSource | null }): Promise<AddWordStatus>`.

- [ ] **Step 1: Update tests** in `selection.test.ts`:
  ```ts
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "listening" }), ["listening", "recognition", "production", "save"]);
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "reading" }), ["recognition", "production", "save"]);
  assert.deepEqual(markChoices({ source: { type: "tcf", tcfQuestionId: id }, skill: "reading" }, { notebookLocked: true }), ["recognition", "production"]);
  assert.deepEqual(markChoices({ source: { type: "reading", documentId: "abc" }, skill: null }), ["save"]);
  assert.deepEqual(markChoices({ source: null, skill: null }), ["save"]);
  assert.equal(saveSurface("disappoint", "décevoir", null), "décevoir");
  assert.equal(saveSurface("déçu", "décevoir", { type: "tcf", tcfQuestionId: id }), "déçu");
  ```
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement both in `selection.ts`: `save` is appended for TCF, alone for reader and no source; `notebookLocked` removes `save` only when other choices remain (a lone `save` stays so the members-only note shows). `saveSurface` returns the entry lemma when `source` is null, else the selected word. Tests pass.
- [ ] **Step 4:** `markDictionaryWord`: `source: LookupSource | null`; throw `new Error("A source is required for this mark")` when `source === null && kind !== "save"`. With no source skip `assertLookupSource` and `recordOccurrence`; surface = `saveSurface(...)`. Still `upsertEntry` / `upsertAlias` / recognition `upsertGap`. For `save`, call `addWordRecordForUser(user.id, { lemma: entry.lemma, entryId: entry.id, sentence: sentence || null, source: input.source })`.
- [ ] **Step 5:** Rename `addWordCardForUser` → `addWordRecordForUser` with the signature above. Keep the saved-at update, enrichment `after()`, and duplicate / revive rules. Insert `kind: "vocabulary"`, `lemma`, `vocabularyGapId`, `dictionaryEntryId: entryId`, `sentence` (≤ 500), `topic: wordRecordTopic(lemma)`, `point: wordRecordTitle(lemma, translation ?? "")`, `body: null`, `sourceQuestionId` (tcf) or `sourceDocumentId` (own reader document), and for tcf `sourceLocator` via `explanationLocatorLabel` (same query as `addTutorCard`). When the entry's `aiExtras` is null, also `after(() => fillEntryExtras(entryId))` with errors logged, not thrown. When the revived / existing row has no `dictionaryEntryId`, set it.
- [ ] **Step 6:** `entry-card.tsx`: `choices = markChoices(attr, { notebookLocked: locked })` where `locked = useFeatureLocked("notebook")`; `notebookLocked` (for the note) = `locked && choices.length === 1 && choices[0] === "save"`; `mark` no longer returns early when `attr.source` is null. `companion-provider.tsx`: toolbar uses `markChoices(selected.attr, { notebookLocked })`; `markFromToolbar` passes `source: s.attr.source` (may be null only for save).
- [ ] **Step 7:** typecheck, lint, test → pass. Commit `feat(notebook): Add to notebook from the Dictionary tab and TCF pages`.

### Task 5: Records on the notebook page and in review

**Files:**
- Modify: `src/lib/tcf/notebook/queries.ts` (`NotebookListItem`, `listNotebook`), `src/lib/actions/tcf-notebook.ts` (`getNotebook`, `NotebookReviewCard`, `getDueNotebookCards`, `generateNotebookReview`), `src/app/(main)/_components/notebook-list.tsx`, `src/app/(main)/_components/notebook-cards.ts`, `src/lib/ai/tutor.ts` (`REVIEW_SYSTEM_PROMPT`, `generateReviewItems`), `src/app/(main)/review/session/_components/notebook-review-runner.tsx`
- Create: `src/lib/tcf/notebook/record-view.ts`, `src/lib/tcf/notebook/record-view.test.ts`

**Interfaces:**
- Consumes: `entriesByIds` / `DictionaryEntryView` (`src/lib/dictionary/lookup.ts`).
- Produces: `NotebookListItem` gains `body: string | null`, `sentence: string | null`, `word: WordRecordView | null` and loses `front`/`back`; `wordRecordView(entry: DictionaryEntryView | null, sentence: string | null): WordRecordView | null` where `WordRecordView = { lemma: string; ipa: string | null; pos: string; senses: string[]; examples: string[]; phrases: string[]; sentence: string | null }`; `NotebookReviewCard` = `{ noteId, kind, point, body, box, sourceQuestionId, sourceLocator }`; `generateReviewItems(cards: Array<{ kind; topic; point; body: string }>)`.

- [ ] **Step 1: Write the failing test** `record-view.test.ts`: an entry with 5 senses, `aiExtras.senseOrder = [2, 0]`, 4 AI examples and 3 collocations gives `senses` = glosses of 2, 0, then the rest up to 3 in total; `examples` = first 3 AI `fr` strings (dictionary sense examples when `aiExtras` is null); `phrases` = collocation `fr`s (max 4); `wordRecordView(null, "Le film m'a déçu.")` returns `null`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `record-view.ts`. Test passes.
- [ ] **Step 4:** `listNotebook` selects `body`, `sentence`, `dictionaryEntryId`; `getNotebook` loads the entries for all ids in one `entriesByIds` call and fills `word` with `wordRecordView(entry, sentence)` (null for non-vocabulary). Remove `front`/`back` from list and review types (undo Task 1's `?? ""`).
- [ ] **Step 5:** `notebook-list.tsx` per spec §5.3: the row (title, chips, source, Dismiss) is the toggle; expanded shows, for a word, IPA · POS, numbered senses, "Examples", "Phrases", "Met in « … »" (each section only when non-empty), then `body` via `TcfMarkdown` as "Note"; for other kinds, `body` via `TcfMarkdown`. No "Show answer". Empty-state copy says "entries" instead of "cards".
- [ ] **Step 6:** Review: `REVIEW_SYSTEM_PROMPT` says "notebook records" and each item applies the record's point; `generateReviewItems` lists `${i}. [kind] point` + topic + `\nRecord: ${body}`. `generateNotebookReview` / `getDueNotebookCards` select `body` (null → `point`). Runner fallback: prompt `Do you remember: <point>?`, button "Show note", reveal renders `body` with `TcfMarkdown`, then the existing self-grade buttons; the post-answer panel shows `point` + `body`.
- [ ] **Step 7: Real run.** Generate one review batch from three existing non-vocabulary notes through `generateReviewItems` (scratchpad script, read-only on notes) and print stem + options + answer. Expected: 3 valid items (`validateReviewItem` non-null). Cost: 1 call.
- [ ] **Step 8:** typecheck, lint, test → pass. Commit `feat(notebook): show records on the notebook page and quiz from them`.

### Task 6: Sample workspace

**Files:**
- Modify: `src/lib/sample-workspace/notebook.ts`, `src/lib/sample-workspace/notebook.test.ts`
- Delete: `src/lib/tcf/notebook/dictionary-card.ts` and `dictionary-card.test.ts` (no callers left after this task)

**Interfaces:**
- Consumes: `wordRecordTitle`, `wordRecordTopic`, `entryIdsForLemmas`.

- [ ] **Step 1:** Update `notebook.test.ts`: `AuthorNote` fixture has `body: "b"` (no front/back) and planned rows carry `body: "b"`. Run → FAIL. **Step 2:** `AuthorNote` picks `body` (+ `sentence`); `planSampleNotes` copies `body` and `sentence`; `seedSampleNotebook` selects them. Test passes.
- [ ] **Step 3:** `seedSampleWordCards` builds rows with `point: wordRecordTitle(...)`, `topic: wordRecordTopic(...)`, `sentence: sentenceContext`, `body: null`, `dictionaryEntryId` from `entryIdsForLemmas(lemmas, tx)`.
- [ ] **Step 4:** `npm run sample:check` → passes (rolled back). Paste its counts. typecheck, lint, test → pass.
- [ ] **Step 5:** Commit `feat(notebook): sample workspace seeds records`.

### Task 7: Backfill existing vocabulary rows

**Files:**
- Create: `scripts/notebook-records-backfill.ts`; `package.json` script `"notebook:backfill-records": "tsx scripts/notebook-records-backfill.ts"`

Follows the dropped `scripts/migrate-saved-words-to-notebook.ts` conventions (`git show 785900d^:scripts/migrate-saved-words-to-notebook.ts`): dotenv, one transaction, `--dry` rolls back via a thrown `DryRun` after printing counts.

- [ ] **Step 1:** For every `kind = 'vocabulary'` row with `dictionary_entry_id is null`: set `dictionary_entry_id` from `entryIdsForLemmas`. For rows with `source_message_id is null` (dictionary-made), set `sentence` = the second line of `front` when present, and `body = null`. Counts: `{ processed, entryResolved, unresolved, dictionaryMade, bodyCleared }`.
- [ ] **Step 2:** `npm run notebook:backfill-records -- --dry` (production, read-and-rollback). Paste counts to the user.
- [ ] **Step 3: Ask the user**, then run without `--dry`. Paste counts.
- [ ] **Step 4:** Commit `chore(notebook): backfill dictionary links on existing word records`.

### Task 8: End-to-end check and deploy

- [ ] **Step 1:** `npm run typecheck && npm run lint && npm test` → all pass; paste the totals.
- [ ] **Step 2: Ask the user** before writing to their notebook, then on the dev server (the user's `:3000`, else `preview_start`): Make card on one answer → draft with Note → Add; Add to notebook from a TCF selection, the Dictionary tab (an English query, e.g. "disappoint") and a Library document; open `/notebook` and expand each; run one notebook review session. Screenshot the notebook page with one word and one tutor record expanded. As a guest view, confirm the TCF toolbar has no Add to notebook.
- [ ] **Step 3:** Inspect `git diff main...` for exam content before merging (no quoted exam text in tracked files).
- [ ] **Step 4: Ask the user** to merge and push. Migration 0045 is already on production (Task 1), so the push is safe. Check the Vercel deployment status on the commit afterwards.
- [ ] **Step 5 (later release, not this branch):** migration dropping `front` / `back`.
