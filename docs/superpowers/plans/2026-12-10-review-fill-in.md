# Review as Fill-in-the-Blank Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn word review and notebook review into typed fill-in-the-blank cards built on one French sentence.

**Architecture:** Part A (Tasks 1–6) replaces the word cards. Pure helpers in `src/lib/vocabulary/word-cloze.ts`
choose the sentence, find and blank the word and grade the answer. A server module builds cards from
the learner's original sentence (translated once by AI and cached on `user_vocabulary`) or from
dictionary examples. Part B (Tasks 7–9) adds a cloze shape to the notebook's AI review items and
reuses Part A's grading and card component. Each part ships on its own.

**Tech Stack:** Next.js (App Router, server actions), Drizzle + postgres.js, Zod, OpenAI SDK against Nebius (`getChatAI`), `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-10-word-review-cloze-design.md` (Part A) and
`docs/superpowers/specs/2026-12-10-notebook-review-cloze-design.md` (Part B).

## Global Constraints

- Commit messages: plain conventional commits, **no `Co-Authored-By` or "Generated with" trailers** (CLAUDE.md overrides the default).
- `DATABASE_URL` is production. **Ask the author before `npm run db:init` and before any script that writes to the database or calls paid AI.**
- No TCF text in tracked files (tests, fixtures, docs, comments). Tests use invented sentences. Inspect the staged diff before each commit.
- Every chat call: `assertAiBudget(bucket)` first, `getChatAI(bucket)`, `...REASONING`. Guests never reach paid AI (`assertAiBudget` / `getChatAI` already refuse them), so guest paths must work without it.
- Errors the learner reads are `UserFacingError`; client shows `userErrorMessage(err, fallback)`.
- UI: semantic tokens only; single-line input uses `--radius-field`; buttons are `Button`; the card keeps `data-dict-source="none"`.
- Read `node_modules/next/dist/docs/` for `loading.tsx` before adding one (AGENTS.md: this Next version differs).
- Only essential tests: pure helpers and validators. No UI or navigation tests.
- Checks per task: `npm run typecheck && npm run lint && npm test`.

## Review Focus

1. The learner types the word with its elided article or pronoun (`l'ensemble`, `s'est blessé`) or with capital letter / final punctuation → still correct. Test in Task 1 (`gradeFill`).
2. Two due words saved from one sentence → never on adjacent cards. Test in Task 1 (`spreadSharedSentences`).
3. AI returns an answer that is not in its sentence, or a sentence not taken from the input text → that card falls back and nothing is cached. Test in Task 3 (`validateClozeItem`).
4. A dictionary entry with no `dictionary_forms` rows (AI-only entries) → the lemma alone is searched; no crash. Test in Task 1 (`findForm`).
5. A grade request retried after a network error, on a card that grades two gaps → each gap graded once (per-gap request keys `${requestKey}:${gapId}`). Owned by Task 4; checked manually there (database path).

---

## Part A: word cards

### Task 1: Pure cloze helpers

**Files:**
- Create: `src/lib/vocabulary/word-cloze.ts`
- Test: `src/lib/vocabulary/word-cloze.test.ts`
- Modify: `src/lib/vocabulary/leitner.ts`, `src/lib/vocabulary/leitner.test.ts`

**Interfaces:**
- Produces:
  - `type ClozeVariant = { kind: "met" } | { kind: "example"; index: number } | { kind: "gloss" }`
  - `findForm(sentence: string, forms: string[]): { start: number; end: number; form: string } | null`: longest form first, case-insensitive (NFC), whole word, also right after an elided prefix (`l' d' j' m' n' s' t' qu'`, straight or curly apostrophe). `form` is the text as it appears in the sentence.
  - `blankAt(sentence: string, m: { start: number; end: number }): string` → the blank is `____`.
  - `chooseVariant(o: { attempts: number; hasMet: boolean; examples: number; sameWord: boolean | null }): ClozeVariant`: spec "Which sentence a review uses"; `sameWord === false` → always `met`.
  - `gradeFill(given: string, expected: string, alsoAccept: string[]): { correct: boolean; accentOnly: boolean; otherForm: boolean }`: uses `normalizeFillAnswer` from `src/lib/quiz/grading.ts`; strips a leading elided prefix from `given` before comparing; `alsoAccept` (lemma, surface) → correct with `otherForm: true`.
  - `hintFor(expected: string): string`: first letter then `_` per remaining letter, spaces kept (`"dégusté"` → `"d _ _ _ _ _ _"`).
  - `spreadSharedSentences<T>(cards: T[], key: (c: T) => string | null): T[]`: reorders so no two adjacent cards share a non-null key when possible; otherwise keeps order.
  - In `leitner.ts`: `leitnerAfterHint(box: number, now: Date): { box: number; status: "active"; dueAt: Date }`: same box, due in one day.

- [ ] **Step 1: Write the failing tests** (invented sentences only)

```ts
test("findForm finds an inflected form, longest first", () => {
  const m = findForm("Elle cherche ses clés.", ["cherche", "cherch", "chercher"]);
  assert.deepEqual(m && { form: m.form }, { form: "cherche" });
});
test("findForm matches after an elided prefix and ignores word fragments", () => {
  assert.equal(findForm("L'ensemble du groupe chante.", ["ensemble"])?.form, "ensemble");
  assert.equal(findForm("Il est désolé.", ["sole"]), null);
});
test("findForm with only the lemma", () => assert.equal(findForm("Un roman court.", ["roman"])?.form, "roman"));
test("blankAt", () => assert.equal(blankAt("Je cherche la clé.", { start: 3, end: 10 }), "Je ____ la clé."));
test("chooseVariant", () => {
  assert.deepEqual(chooseVariant({ attempts: 0, hasMet: true, examples: 2, sameWord: true }), { kind: "met" });
  assert.deepEqual(chooseVariant({ attempts: 3, hasMet: true, examples: 2, sameWord: true }), { kind: "example", index: 0 });
  assert.deepEqual(chooseVariant({ attempts: 0, hasMet: false, examples: 2, sameWord: null }), { kind: "example", index: 0 });
  assert.deepEqual(chooseVariant({ attempts: 2, hasMet: true, examples: 0, sameWord: null }), { kind: "met" });
  assert.deepEqual(chooseVariant({ attempts: 4, hasMet: true, examples: 3, sameWord: false }), { kind: "met" });
  assert.deepEqual(chooseVariant({ attempts: 0, hasMet: false, examples: 0, sameWord: null }), { kind: "gloss" });
});
test("gradeFill", () => {
  assert.deepEqual(gradeFill("dégusté", "dégusté", []), { correct: true, accentOnly: false, otherForm: false });
  assert.deepEqual(gradeFill("degusté", "dégusté", []), { correct: true, accentOnly: true, otherForm: false });
  assert.deepEqual(gradeFill("Déguster.", "dégusté", ["déguster"]), { correct: true, accentOnly: false, otherForm: true });
  assert.equal(gradeFill("l'ensemble", "ensemble", []).correct, true);
  assert.equal(gradeFill("goûté", "dégusté", ["déguster"]).correct, false);
  assert.equal(gradeFill("  ", "dégusté", []).correct, false);
});
test("hintFor", () => assert.equal(hintFor("dégusté"), "d _ _ _ _ _ _"));
test("spreadSharedSentences keeps shared sentences apart", () => {
  const out = spreadSharedSentences(["a1", "a2", "b", "c"], (c) => c[0]);
  for (let i = 1; i < out.length; i++) assert.notEqual(out[i][0] === "a" && out[i - 1][0] === "a", true);
});
// leitner.test.ts
test("a hinted correct answer keeps the box, due tomorrow", () =>
  assert.deepEqual(leitnerAfterHint(3, now), { box: 3, status: "active", dueAt: new Date("2026-11-24T12:00:00Z") }));
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, the functions are not defined.
- [ ] **Step 3: Implement** the signatures above in `word-cloze.ts` (no db or server-only imports, like `leitner.ts`) and `leitnerAfterHint` in `leitner.ts`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(vocabulary): fill-in helpers for word review`

### Task 2: Cache columns on `user_vocabulary`

**Files:**
- Modify: `src/lib/db/schema.ts` (`userVocabulary`)
- Create: `drizzle/0047_*.sql` (generated)

**Interfaces:**
- Produces: `userVocabulary.clozeFr` text, `clozeAnswer` text, `clozeEn` text, `clozeGloss` text, `clozeSameWord` boolean, `clozeAt` `timestamp("cloze_at", { withTimezone: true })`. All nullable.

- [ ] **Step 1:** Add the six columns, each with a one-line doc comment as in the spec's "Cache on the word".
- [ ] **Step 2:** `npm run db:generate`. Expected: one new migration with six `ALTER TABLE "user_vocabulary" ADD COLUMN` lines and nothing else.
- [ ] **Step 3:** Ask the author, then `npm run db:init`. Expected: migration applied.
- [ ] **Step 4:** `npm run typecheck && npm run lint`. Expected: clean.
- [ ] **Step 5: Commit** `feat(db): cache the original sentence's fill-in on the learner's word`

### Task 3: The batched AI translation

**Files:**
- Create: `src/lib/ai/word-cloze.ts`
- Modify: `src/lib/vocabulary/word-cloze.ts`, `src/lib/vocabulary/word-cloze.test.ts` (validator)

**Interfaces:**
- Consumes: `findForm` (Task 1).
- Produces:
  - `type ClozeSourceInput = { id: string; lemma: string; gloss: string; surface: string; text: string }` (`text` at most 400 characters, already trimmed to the sentence).
  - `type ClozeCache = { sentence: string; answer: string; en: string; sameWord: boolean; gloss: string }`
  - In `word-cloze.ts` (pure): `validateClozeItem(input: ClozeSourceInput, raw: unknown): ClozeCache | null`: `sentence` non-empty, ≤ 300 characters, and its normalised text (NFC, collapsed spaces, lowercase) occurs in the input text's; `findForm(sentence, [answer])` matches; `en` and `gloss` non-empty; `sameWord` boolean. `answer` is returned as it appears in the sentence.
  - In `src/lib/ai/word-cloze.ts`: `translateClozeSentences(items: ClozeSourceInput[]): Promise<Map<string, ClozeCache>>`: one `getChatAI("lookup")` call with `MODELS.lookup`, `...REASONING`, `zodResponseFormat`, temperature 0.2; at most 20 items (throws above); returns only validated items, keyed by `id`. The prompt asks for, per item: the one sentence containing the word, copied exactly; `answer` = the word as written in it (the whole verb form for a reflexive verb, without the pronoun); an English translation of the sentence; `sameWord` = whether the word in the sentence is this lemma with this meaning (the gloss is given); `gloss` = its English meaning in this sentence.

- [ ] **Step 1: Write the failing validator tests**

```ts
const input = { id: "1", lemma: "chercher", gloss: "to look for", surface: "cherche", text: "Bonjour. Je cherche la poste, s'il vous plaît." };
const ok = { sentence: "Je cherche la poste, s'il vous plaît.", answer: "cherche", en: "I'm looking for the post office, please.", sameWord: true, gloss: "look for" };
test("a valid item passes", () => assert.deepEqual(validateClozeItem(input, ok), ok));
test("an answer missing from the sentence fails", () => assert.equal(validateClozeItem(input, { ...ok, answer: "trouve" }), null));
test("a sentence not taken from the text fails", () => assert.equal(validateClozeItem(input, { ...ok, sentence: "Je cherche un taxi." }), null));
test("empty English fails", () => assert.equal(validateClozeItem(input, { ...ok, en: " " }), null));
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `validateClozeItem`, then `translateClozeSentences` (follow `src/lib/ai/lookup.ts` for the call shape).
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ai): translate original sentences for word fill-in cards`

### Task 4: Build and grade cards on the server

**Files:**
- Create: `src/lib/vocabulary/word-cloze-cards.ts` (`import "server-only"`)
- Modify: `src/lib/actions/vocab-gaps.ts` (`GapReviewCard`, `getDueGapCards`, `gradeGapReview`), `src/lib/vocabulary/gaps.ts` (`gradeGapInTransaction`)

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `type GapReviewCard = { gapIds: string[]; mode: "meaning" | "listening"; typeLabel: "Unknown" | "Misheard" | "To reuse"; lemma: string; box: number; variant: ClozeVariant; sentence: string | null /* blanked */; en: string | null /* null for listening */; spoken: string | null /* full sentence, listening only */; hint: string; sentenceKey: string | null }`. The expected form is not in it.
  - `type GapReviewResult = { correct: boolean; accentOnly: boolean; otherForm: boolean; expected: string; lemma: string; gloss: string; wrongWord: boolean; metIn: string | null; original: string | null; en: string | null; box: number; status: VocabGapStatus }`
  - `getDueGapCards(limit = 20): Promise<GapReviewCard[]>` (same name and callers as today).
  - `gradeGapReview(input: { gapIds: string[]; variant: ClozeVariant; answer: string; hinted: boolean; requestKey: string }): Promise<GapReviewResult>`. "I don't know" sends `answer: ""`.
  - In `word-cloze-cards.ts`: `loadClozeSources(userId: string, lemmas: string[])` (one query each for vocabulary rows with cache columns, notebook word records' `sentence` / `sourceLocator` / `sourceDocumentId` and document title, dictionary entries with forms; attempt counts per gap from `vocabulary_review_attempts`), `fillMissingCache(userId: string, sources): Promise<void>` (members and admins only; one `translateClozeSentences` call, a 10-second `AbortSignal.timeout`, failures logged and ignored; writes the six columns), and `buildCard(source, gaps): { card: GapReviewCard; expected: string; alsoAccept: string[] }`, used by both actions so the card and its grading cannot disagree.
- Behaviour pinned by the spec: original sentence = notebook record `sentence`, else `sentenceAround(sentence_context, surface)`; without a cache, blank it in code (stored surface first, then forms) and show the stored gloss in place of `en`; the `gloss` variant shows the gloss alone and expects the lemma (surface also accepted); examples = AI examples then sense examples, `en` required, skipped when `findForm` fails; `recognition` and `production` gaps of one lemma become one card graded on both; cards still require `user_vocabulary.translation`; order by due date, then `spreadSharedSentences` on `sentenceKey`; listening cards carry `spoken` and no `en`.
- Grading: `assertAiBudget` is not called (no AI). Each gap graded with `gradeGapInTransaction` and key `${requestKey}:${gapId}`; hinted and correct → `leitnerAfterHint`, `gradingMethod: "objective_hint"`, with the same "no longer due" check as `objective`.

- [ ] **Step 1:** Implement `word-cloze-cards.ts` and the two actions; remove the distractor pool and the four-option code.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test`. Expected: clean (the runner is updated in Task 5; until then typecheck may fail only in `gap-review-runner.tsx`).
- [ ] **Step 3: Commit** together with Task 5 (the action's shape changes with its UI).

### Task 5: The card, speech rate and loading state

**Files:**
- Create: `src/components/review/fill-in-card.tsx` (presentational: blanked sentence, English, input, Hint, I don't know, Check, reveal slot; reused in Task 9)
- Modify: `src/app/(main)/vocabulary/review/_components/gap-review-runner.tsx`, `src/hooks/use-speech.ts`, `src/app/(main)/review/session/_components/review-session.tsx` (only if `GapReviewRunner` props change; keep `initialCards` / `onDone`)
- Create: `src/app/(main)/vocabulary/review/loading.tsx`, `src/app/(main)/review/session/loading.tsx` ("Preparing your cards…")

**Interfaces:**
- Consumes: `GapReviewCard`, `gradeGapReview`, `GapReviewResult` (Task 4).
- Produces: `speakFrench(text: string, rate = 1): void`; `FillInCard` props `{ sentence: string | null; en: string | null; hint: string; disabled: boolean; onSubmit(answer: string, hinted: boolean): void; onDontKnow(): void; children?: ReactNode /* reveal */ ; audio?: { onPlay(): void; onSlow(): void } }`.
- Behaviour: listening cards speak `spoken` once on show, replay, slow (0.75); without speech support they render as meaning cards (show `en`). Meaning cards show the speaker only after answering. Reveal: `✓/✗ expected`, accent note when `accentOnly`, form note when `otherForm`, `lemma: gloss`, "The dictionary picked the wrong word" when `wrongWord`, `metIn`, `original` when the variant was an example. Mastered / Dismiss apply to every id in `gapIds`. Enter checks, Enter again goes next. Retry on save error as today.

- [ ] **Step 1:** Build `FillInCard`, rewrite the runner, add `rate`, add both `loading.tsx` files.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test`. Expected: clean.
- [ ] **Step 3:** On localhost (the author's dev server on :3000 if running), check: a meaning card right, wrong, with hint, with accent slip; I don't know; a listening card if one exists (or mark a word Misheard on a TCF listening page); a browser without speech (Chrome DevTools: disable `speechSynthesis` via a snippet) falls back to meaning.
- [ ] **Step 4: Commit** Tasks 4–5: `feat(vocabulary): word review as fill-in-the-blank`

### Task 6: Run over real data

**Files:** a scratch script in the session scratchpad (not tracked).

- [ ] **Step 1:** Ask the author (it calls paid AI about three times and writes cache columns in production). Then run `loadClozeSources` + `fillMissingCache` + `buildCard` for the author's due cards and print: cards; variant met / example / gloss; cache ok / invalid / failed; `sameWord: false` count with lemmas.
- [ ] **Step 2:** Paste the counts to the author, with the wrong-word lemmas (expected to include *garer*, *courir*, *ensemble*).
- [ ] **Step 3:** Open `/vocabulary/review` and `/review/session` on localhost and answer three cards.

---

## Part B: notebook review

### Task 7: The cloze review item

**Files:**
- Modify: `src/lib/db/schema.ts` (`TcfGeneratedReviewItem` type), `src/lib/tcf/tutor/schemas.ts` (`ReviewBatchSchema`, `validateReviewItem`), `src/lib/ai/tutor.ts` (`REVIEW_SYSTEM_PROMPT`)
- Test: `src/lib/tcf/tutor/schemas.test.ts` (create if missing, else extend)

**Interfaces:**
- Produces:
  - `type TcfChoiceItem = { format?: "choice"; stem: string; options: string[]; answer: number; spoken: string | null }` (old rows have no `format`)
  - `type TcfClozeItem = { format: "cloze"; instruction: string; sentence: string; en: string; answers: string[]; spoken: string | null }`
  - `type TcfGeneratedReviewItem = TcfChoiceItem | TcfClozeItem`
  - `ReviewBatchSchema` items: `index`, `format` (`"choice" | "cloze"`), and every field of both shapes as nullable (structured outputs need one object shape).
  - `validateReviewItem(raw: unknown, kind: TcfNoteKind): TcfGeneratedReviewItem | null`: comprehension accepts only `choice` (today's checks); grammar, hearing and vocabulary accept only `cloze`: exactly one `___`; 1–3 non-empty answers, each ≤ 40 characters; no answer inside `instruction` (normalised); `en` non-empty; hearing: `spoken` equals `sentence` with `answers[0]` in place of `___` (spaces and case normalised), else `spoken` null.
- Prompt: the spec's "Generation" rules, added to the existing ones (apply the point, new material, topic).

- [ ] **Step 1: Write the failing tests** (invented sentences)

```ts
const cloze = { format: "cloze", instruction: "Complete with the right form.", sentence: "Il faut que tu ___ à l'heure.", en: "You have to be on time.", answers: ["sois"], spoken: null };
test("grammar cloze passes", () => assert.deepEqual(validateReviewItem(cloze, "grammar"), cloze));
test("two blanks fail", () => assert.equal(validateReviewItem({ ...cloze, sentence: "Il ___ que tu ___." }, "grammar"), null));
test("answer in the instruction fails", () => assert.equal(validateReviewItem({ ...cloze, instruction: "Use sois." }, "grammar"), null));
test("hearing needs spoken matching the filled sentence", () => {
  assert.equal(validateReviewItem({ ...cloze, spoken: "Il faut que tu sois à l'heure." }, "hearing")?.format, "cloze");
  assert.equal(validateReviewItem({ ...cloze, spoken: "Il faut partir." }, "hearing"), null);
});
test("comprehension rejects cloze", () => assert.equal(validateReviewItem(cloze, "comprehension"), null));
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the types, schema, validator and prompt.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS except call sites fixed in Task 8.
- [ ] **Step 5:** Ask the author, then generate items for the author's due notebook cards on localhost (one tutor call) and show them with counts: cards, cloze / choice / invalid. Adjust the prompt until the author is satisfied.
- [ ] **Step 6: Commit** `feat(notebook): fill-in review items for grammar, hearing and word records`

### Task 8: Grade typed notebook answers

**Files:**
- Modify: `src/lib/actions/tcf-notebook.ts` (`gradeNotebookCard`), `src/app/api/tcf/notebook-review/route.ts`, `src/app/(main)/review/session/_components/review-session.tsx` (`itemsFor`)

**Interfaces:**
- Consumes: `validateReviewItem`, `TcfClozeItem` (Task 7); `gradeFill`, `leitnerAfterHint` (Task 1).
- Produces: `gradeNotebookCard(input: { noteId: string; item: TcfGeneratedReviewItem | null; chosen: number | null; typed: string | null; hinted: boolean; selfCorrect: boolean | null }): Promise<{ box: number; status: "active" | "mastered"; correct: boolean; accentOnly: boolean }>`. Cloze: `typed` required (empty string = I don't know); graded with `gradeFill(typed, answers[0], answers.slice(1))`; hinted and correct → `leitnerAfterHint`. Choice and self-grade unchanged. `tcf_note_reviews.generated` stores the item; `chosen` stays null for cloze.
- `itemsFor` accepts either shape (check `format === "cloze"` fields, else today's check).

- [ ] **Step 1:** Implement; keep the transaction and the "no longer due" check.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test`. Expected: clean except the runner (Task 9).
- [ ] **Step 3: Commit** with Task 9.

### Task 9: The notebook fill-in card

**Files:**
- Modify: `src/app/(main)/review/session/_components/notebook-review-runner.tsx`

**Interfaces:**
- Consumes: `FillInCard`, `speakFrench(text, rate)` (Task 5); `gradeNotebookCard` (Task 8).
- Behaviour: cloze items render `FillInCard` with `instruction` above; hearing hides `en` until answered and speaks `spoken` on show (replay, slow); reveal shows the accepted answer, the English for hearing, and the record's note as today. Choice items and the self-graded flashcard unchanged.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm run typecheck && npm run lint && npm test`. Expected: clean.
- [ ] **Step 3:** On localhost: a grammar, a hearing and a comprehension card, plus a flashcard (block `/api/tcf/notebook-review` in DevTools to force the fallback).
- [ ] **Step 4: Commit** Tasks 8–9: `feat(notebook): typed fill-in answers in notebook review`
