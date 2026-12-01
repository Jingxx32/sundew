# Dictionary UI + Pet Companion Implementation Plan (Plan 2 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the imported dictionary into the learner-facing feature: select-to-look-up and type-to-look-up from one Sundew pet that lives on every signed-in page, explicit Mark, a conjugation panel, AI extras generated on first look-up, and the TCF tutor moved into the pet's Ask tab.

**Architecture:** Server side: a read-only lookup module over `dictionary_entries` / `dictionary_forms` / a new `dictionary_surface_stats`, plus server actions for look-up (no AI), AI extras and in-sentence explanations (members, budgeted), Mark/Save (no AI), and conjugation tables (`french-verbs`). Client side: one `CompanionProvider` mounted in both app shells owns the selection toolbar, the look-up bubble, the conjugation panel and the pet; pages declare what they offer (`data-dict-source` attributes on French text, `useCompanionPage` for Ask and exam sleep). `TutorDock`, `MarkGapFloater` and `WordLookupPopover` are removed.

**Tech Stack:** Next.js (this repo's version — read `node_modules/next/dist/docs/` before writing client/server boundaries), React client components, Drizzle + postgres.js, `tsx --test`, Tailwind with the semantic tokens in `globals.css`, `french-verbs` + `french-verbs-lefff`.

**Spec:** `docs/superpowers/specs/2026-11-30-pet-dictionary-design.md` (sections 2–6; section 1 is done, PR #14). Data facts used below come from the production import of 2026-12-01.

## Global Constraints

- Branch `feat/pet-dictionary` (worktree `.claude/worktrees/pet-dictionary`, cut from `origin/main` at `a8e3f65`); first commit = this plan.
- Commits: plain conventional-commit messages, **no `Co-Authored-By` / "Generated with" trailers**.
- UI text is English only (no Chinese). Semantic tokens only (`text-muted-foreground`, `bg-surface`, `border-border`, `text-primary`…), never raw colours. Actions are pills (`Button`); content (cards, panels) is rectangular. Match the spacing/composition of the neighbouring components (`tutor-dock.tsx`, `word-lookup-popover.tsx`, `ui/`).
- Guests never trigger AI. Every AI server action calls `assertAiBudget(...)` and is listed in `AI_BUDGET_EXPORTS` in `src/lib/access/guard-coverage.test.ts`; every AI call uses `getChatAI("lookup")` (named bucket).
- Errors shown to users: throw `UserFacingError`; client shows `userErrorMessage(err, fallback)`.
- Never put non-action helpers in a `"use server"` file (every export there is callable from the client).
- Desktop web first; mobile only needs to not break (pet hidden below `md`, toolbar still works).
- `prefers-reduced-motion: reduce` turns every pet animation off.
- No UI or navigation tests (author's rule); unit-test pure helpers; verify UI in the browser as admin, member and guest.
- Verification per task: `npm test`, `npm run typecheck`, `npm run lint`.

## Decisions this plan makes (spec left them to the builder)

1. **Homograph counts (author recommended, not vetoed):** a new `dictionary_surface_stats` table holds per-surface-form TCF stats. The bubble header shows "“est” appears in 2,036 TCF questions · first seen A1"; entry cards show only the level badge, never a per-entry count.
2. **Homograph order:** entries whose every sense is tagged `literary`, `archaic`, `obsolete`, `rare`, `dated`, `Quebec`, `Louisiana`, `colloquial` or `slang` go last; then by `tcf_question_count` desc (a lemma's count aggregates all its forms, so `être` outranks `est` "east", `cela` outranks `celer`).
3. **Duplicate form rows** (one from the conjugation table, one from a form-of record) collapse into one `matchedAs` list per entry, deduplicated.
4. **Ask on review pages:** the TCF retry queue already uses `DrillRunner` (question tutor). Notebook review cards with a `sourceQuestionId` get the question tutor for that question (`revealed: true`). Notebook cards without one and vocabulary gap review show the Dictionary tab only. (Spec asked for a new card-level tutor context; deferred — no new tutor prompt in this plan.)
5. **"In this sentence"** is generated on demand and not cached (one small call; the old per-user cache only existed for saved words).
6. **English input:** typed text with no form match is searched in sense glosses (whole-word, case-insensitive, max 8 entries). "Create entry" (AI-only entry) is offered to members only when both the form and gloss searches return nothing.
7. **Selection pronunciation** uses the browser's `speechSynthesis` (`fr-FR`); the entry's play button uses the Wiktionary recording.
8. **Vocabulary page and AI "enrich" stay as they are** in this plan (spec left retiring them to the builder): new marks write `user_vocabulary` from the dictionary entry, old rows are untouched, and no lemma migration is needed because nothing reads old rows through the dictionary.

## Review Focus

1. **Exam mode:** while `exam-runner` is running, no toolbar, no bubble, no ⌘K panel, pet asleep — even if the learner selects text or presses ⌘K. Test on `companionState` reducer (Task 7).
2. **Guest on an uncached entry:** bubble shows the Wiktionary part with no spinner and no AI call; Ask shows the members-only note. Test on `extrasPolicy` (Task 3).
3. **Selections that are not words** (a whole sentence, digits, 1 letter, >40 chars, more than 4 words) never open the toolbar's Look up/Mark. Test on `selectionToWord` (Task 6).
4. **Pet dragged off-screen or window resized smaller:** position is clamped back into the viewport on load and on resize. Test on `clampPosition` (Task 7).
5. **Mark on a word the learner already marked** updates the gap type without duplicating rows, and Mark never calls AI. Test via `entryToLookupResult` + the action's guard test (Task 4); behaviour checked in the browser.

---

### Task 1: Per-surface TCF stats

**Files:**
- Modify: `src/lib/db/schema.ts` (after `dictionaryForms`), `drizzle/0042_dictionary_surface_stats.sql` (generated, renamed)
- Modify: `src/lib/dictionary/match.ts`, `src/lib/dictionary/match.test.ts`
- Modify: `scripts/dictionary/import.ts`
- Modify: `src/lib/account/owned-tables.test.ts` (shared list)

**Interfaces:**
- Produces: table `dictionarySurfaceStats` (`dictionary_surface_stats`): `form` text PK, `firstLevel` `tcfLevelEnum` not null, `questionCount` integer not null.
- Produces: `matchBank(...)` now returns `{ stats, unknown, surfaces: Map<string, TcfStats> }` — one row per matched bank word (not unknown ones).

- [ ] **Step 1:** Commit this plan: `docs: dictionary UI and pet plan`.
- [ ] **Step 2: Failing test** in `match.test.ts`: two questions (A2 "Je livre un livre.", B1 "des livres") → `surfaces.get("livre")` = `{ firstLevel: "A2", questionCount: 1 }`, `surfaces.get("livres")` = `{ firstLevel: "B1", questionCount: 1 }`, `surfaces.has("zzkq")` false. Add `dictionary_surface_stats` to the owned-tables shared list.
- [ ] **Step 3:** `npm test` → FAIL. Implement; add the table; `npm run db:generate`; rename to `0042_dictionary_surface_stats` (+ journal tag); confirm the SQL only creates this table.
- [ ] **Step 4:** In the import's transaction: `delete from dictionary_surface_stats` then insert all `surfaces` in chunks of 1,000. Dry-run prints the surface count.
- [ ] **Step 5:** `npm test`, typecheck, lint → pass. Commit `feat(dictionary): per-surface TCF stats`.

### Task 2: Look-up query (no AI)

**Files:**
- Create: `src/lib/dictionary/rank.ts`, `src/lib/dictionary/rank.test.ts` (pure)
- Create: `src/lib/dictionary/lookup.ts` (`import "server-only"`, DB)
- Create: `src/lib/actions/dictionary.ts` (`"use server"`)

**Interfaces:**
- Produces (`rank.ts`):
  ```ts
  export type LookupRow = { entryId: string; lemma: string; pos: string; senses: DictSense[]; tcfQuestionCount: number; description: string };
  export function groupAndRank(rows: LookupRow[]): { entryId: string; matchedAs: string[] }[]; // deduped descriptions, ranked (Decision 2)
  export function orderedSenses(senses: DictSense[], extras: DictAiExtras | null): DictSense[]; // applies senseOrder, ignores out-of-range
  export function audioCredit(file: string): string; // "LL-Q150 (fra)-GrandCelinien-livre.wav" → "GrandCelinien"; other files → "Wikimedia Commons"
  ```
- Produces (`lookup.ts`, used only by actions):
  ```ts
  export type DictionaryEntryView = { id: string; lemma: string; pos: string; gender: string | null; ipa: string | null; audio: DictAudio[]; senses: DictSense[]; synonyms: string[]; derived: string[]; tcfFirstLevel: string | null; matchedAs: string[]; aiExtras: DictAiExtras | null; source: DictEntrySource; isVerb: boolean };
  export type DictionaryLookup = { query: string; surface: { questionCount: number; firstLevel: string } | null; entries: DictionaryEntryView[]; via: "form" | "gloss" | "none" };
  export async function findEntries(query: string): Promise<DictionaryLookup>;
  ```
- Produces (action): `export async function lookupDictionary(query: string): Promise<DictionaryLookup>` — `requireUser()`; trims, rejects > 60 chars with `UserFacingError`.

- [ ] **Step 1: Failing tests** (`rank.test.ts`):
  - `groupAndRank` on rows for "est": `être` (count 2500, description "present indicative · 3rd person singular"), `est` adj (count 2036, "dictionary form"), and a duplicate `être` row with "third-person singular present indicative of être" → `[être, est]`, `être.matchedAs` has both descriptions once each.
  - An entry whose only sense is tagged `["literary","transitive"]` ranks after an untagged entry with a lower count (`celer` 133 vs `cela` 40).
  - `orderedSenses([a,b,c], { senseOrder: [2, 0, 1], ... })` → `[c,a,b]`; with `senseOrder: [5]` → `[a,b,c]`; with `null` → `[a,b,c]`.
  - `audioCredit("LL-Q150 (fra)-GrandCelinien-livre.wav")` → `"GrandCelinien"`; `audioCredit("Fr-chien.ogg")` → `"Wikimedia Commons"`.
- [ ] **Step 2:** `npm test` → FAIL. Implement `rank.ts`.
- [ ] **Step 3:** Implement `findEntries`: normalise with `normWord` (from `src/lib/dictionary/wiktionary.ts`) and strip a leading elision (`l'`, `d'`, `qu'`…) the same way `extractWords` does; join forms → entries; `groupAndRank`; load surface stats; if no form hit, gloss search (`exists (select 1 from jsonb_array_elements(senses) s where s->>'gloss' ~* ('\m' || $word || '\M'))`, escape regex metacharacters, limit 8, order by `tcf_question_count` desc). `isVerb` = `pos === "verb" && isKnownVerb(lemma)`.
- [ ] **Step 4:** Implement the action. Add `["src/lib/actions/dictionary.ts", ...]` coverage: every export calls `requireUser()` or `requireFeature(` (extend `guard-coverage.test.ts` with a test for this file — names listed in Tasks 2–5).
- [ ] **Step 5:** Smoke: a tiny `tsx` one-off (not committed) printing `findEntries("dégustait")`, `("est")`, `("taste")`, `("zzkq")` against production; paste the output into the task notes. `npm test`, typecheck, lint. Commit `feat(dictionary): look-up query with ranked homographs`.

### Task 3: AI extras on first look-up, "In this sentence", Create entry

**Files:**
- Create: `src/lib/dictionary/extras.ts` (`server-only`), `src/lib/dictionary/extras-policy.ts` + test (pure)
- Modify: `src/lib/actions/dictionary.ts`, `src/lib/access/guard-coverage.test.ts`

**Interfaces:**
- Produces (pure): `export function extrasPolicy(access: Access, entry: { aiExtras: unknown | null; source: DictEntrySource }): "show" | "generate" | "none"` — `show` when extras exist; `generate` only for `full`/`admin` without extras; `none` for guests without extras.
- Produces (actions, all members-only via `requireFeature("lookup")` + `assertAiBudget("lookup")`):
  ```ts
  export async function generateEntryExtras(entryId: string): Promise<DictAiExtras | null>; // uses buildFillMessages/parseFill/FILL_RESPONSE_FORMAT/FILL_MAX_TOKENS; UPDATE … WHERE id = $1 AND ai_filled_at IS NULL; returns the stored extras (its own or a concurrent writer's)
  export async function explainInSentence(surface: string, sentence: string): Promise<string>; // lookupWord(surface, sentence).in_context; sentence ≤ 600 chars
  export async function createAiEntry(word: string): Promise<DictionaryLookup>; // lookupWord(word, ""); inserts source "ai" entry (senses [{ gloss: lemma_translation }], aiExtras from examples, no ipa/audio), its forms (word → "dictionary form"/"form"), returns findEntries(word)
  ```

- [ ] **Step 1: Failing tests** (`extras-policy.test.ts`): guest + no extras → `"none"`; guest + extras → `"show"`; full + no extras → `"generate"`; admin + extras → `"show"`.
- [ ] **Step 2:** `npm test` → FAIL; implement; PASS.
- [ ] **Step 3:** Implement the three actions; add them to `AI_BUDGET_EXPORTS`; extend the dictionary guard test (members-only names use `requireFeature("lookup")`).
- [ ] **Step 4:** `npm test`, typecheck, lint. Commit `feat(dictionary): AI extras on first look-up`.

### Task 4: Mark and Save without AI

**Files:**
- Create: `src/lib/vocabulary/source-scope.ts` (move `assertLookupSource` out of `src/lib/actions/vocabulary.ts`, `server-only`; vocabulary.ts imports it)
- Create: `src/lib/dictionary/mark.ts` (pure `entryToLookupResult`) + test
- Modify: `src/lib/actions/dictionary.ts`, `src/lib/access/guard-coverage.test.ts` (the `markTcfVocabGap` assertion moves to `markDictionaryWord`)
- Delete (end of Task 9, once unused): `markTcfVocabGap` from `src/lib/actions/vocab-gaps.ts`

**Interfaces:**
- Produces: `export function entryToLookupResult(e: Pick<DictionaryEntryView, "lemma" | "pos" | "gender" | "senses" | "tcfFirstLevel" | "aiExtras">): LookupResult` — `translation` and `lemma_translation` = first ordered sense gloss; `pos` = `"noun · masc."`-style label from pos+gender; `level` = `tcfFirstLevel` clamped to the CEFR enum (fallback `"B1"`); `in_context` = `""`; `examples` = AI example `fr` strings, else Wiktionary sense examples, max 2.
- Produces (action):
  ```ts
  export type MarkKind = VocabGapType | "save";
  export async function markDictionaryWord(input: { entryId: string; surface: string; sentenceContext: string; source: LookupSource; kind: MarkKind }): Promise<{ lemma: string }>;
  ```
  TCF source → `requireTcfPractice()` + `assertTcfQuestionsInScope`; reading source → `requireUser()` + `assertLookupSource`. One transaction: `upsertEntry`, `upsertAlias`, `recordOccurrence`, `upsertGap({ gapType: kind === "save" ? "recognition" : kind, source: "manual" })`; `"save"` also sets `savedAt` like `saveVocabularyWord`. No AI, so guests can mark on free sets.

- [ ] **Step 1: Failing tests** (`mark.test.ts`): a noun m entry with AI extras → `pos "noun · masc."`, `translation` = first ordered gloss, `examples` = AI `fr` strings (max 2); a verb without extras whose first sense has a Wiktionary example → that example; `tcfFirstLevel "C2"` → `level "C2"`, `null` → `"B1"`.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** Move `assertLookupSource`; implement the action; update the guard test.
- [ ] **Step 4:** `npm test`, typecheck, lint. Commit `feat(dictionary): mark and save from the dictionary without AI`.

### Task 5: Conjugation table

**Files:**
- Create: `src/lib/dictionary/conjugation.ts` + test (server-only data: imports `src/lib/conjugation/source.ts` helpers / `french-verbs`)
- Modify: `src/lib/actions/dictionary.ts` (`getConjugationTable`, `requireUser()`)

**Interfaces:**
- Produces:
  ```ts
  export type ConjugationCell = { person: number; pronoun: string; form: string };
  export type ConjugationTense = { key: string; label: string; common: boolean; cells: ConjugationCell[] };
  export type ConjugationTable = { infinitive: string; auxiliary: "avoir" | "être"; pastParticiple: string; moods: { mood: "indicatif" | "subjonctif" | "conditionnel" | "impératif"; tenses: ConjugationTense[] }[] };
  export function conjugationTable(infinitive: string): ConjugationTable | null; // null when !isKnownVerb
  export function findForm(table: ConjugationTable, surface: string): { mood: string; tense: string; person: number }[];
  ```
  Tenses: indicatif = présent, imparfait, passé simple, futur simple, passé composé, plus-que-parfait, passé antérieur, futur antérieur; subjonctif = présent, imparfait, passé, plus-que-parfait; conditionnel = présent; impératif = présent (persons tu/nous/vous only). `common` = the six `DRILL_TENSES` + plus-que-parfait.

- [ ] **Step 1: Failing tests:** `conjugationTable("déguster")` → indicatif/imparfait person 2 form `"dégustait"`, auxiliary `"avoir"`; `conjugationTable("être")` présent person 3 `"sommes"`; impératif présent has 3 cells; `conjugationTable("zzkqer")` → `null`; `findForm(table("déguster"), "dégustait")` contains `{ mood: "indicatif", tense: "imparfait", person: 2 }`.
- [ ] **Step 2:** FAIL → implement (pass library tense ids `PASSE_SIMPLE`, `FUTUR_ANTERIEUR`, `PASSE_ANTERIEUR`, `SUBJONCTIF_IMPARFAIT`, `SUBJONCTIF_PLUS_QUE_PARFAIT`, `IMPERATIF_PRESENT` through `getConjugation` with the same aux/agreement rules as `conjugate()`) → PASS.
- [ ] **Step 3:** Action `getConjugationTable(infinitive): Promise<ConjugationTable | null>`. `npm test`, typecheck, lint. Commit `feat(dictionary): conjugation tables`.

### Task 6: Selection toolbar, look-up bubble, entry card, conjugation panel

**Files:**
- Create: `src/components/dictionary/selection.ts` + test (pure), `selection-toolbar.tsx`, `lookup-bubble.tsx`, `entry-card.tsx`, `conjugation-panel.tsx`, `pronounce.ts`

**Interfaces:**
- Produces (pure `selection.ts`):
  ```ts
  export type DictSourceAttr = { source: LookupSource | null; skill: "listening" | "reading" | null };
  export function parseDictSource(source: string | null, skill: string | null): DictSourceAttr; // "tcf:<uuid>" | "reading:<id>" | anything else → null source
  export function selectionToWord(raw: string): string | null; // trim, NFC; null if <2 or >40 chars, >4 words, no letter
  export function markChoices(attr: DictSourceAttr): MarkKind[]; // tcf listening: listening, recognition, production; tcf reading: recognition, production; reading: save; null source: []
  ```
  Labels: listening "Mal entendu", recognition "Inconnu", production "À réemployer", save "Save".
- Produces (components): `<EntryCard lookup={DictionaryLookup} sentence={string | null} source={LookupSource | null} onMarked onLookup(word) onConjugate(infinitive, surface) />`; `<LookupBubble anchor={DOMRect} …/>`; `<ConjugationPanel infinitive surface onClose />`; `pronounce(text: string): void` (speechSynthesis `fr-FR`, cancels any current utterance).

- [ ] **Step 1: Failing tests** (`selection.test.ts`): `parseDictSource("tcf:3f2…", "listening")` → tcf source + listening; `parseDictSource("reading:abc", null)` → reading source; `parseDictSource("none", null)` → `source: null`; `selectionToWord("  dégustait ")` → `"dégustait"`; `selectionToWord("Il a dégusté un plat local hier")` → `null`; `selectionToWord("12")` → `null`; `markChoices` for each case above, in order.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** Build the components (no tests). Entry card layout = the spec's sketch: header (lemma, IPA, play button, `TCF · <level>` badge), `matchedAs` line, POS/gender, numbered senses (3 visible, "N more senses"), AI section (examples, phrases, synonyms as buttons → `onLookup`), "In this sentence" button when `sentence` and member, Mark menu (`markChoices`), Conjugation button when `isVerb`, credits line ("Source: Wiktionary (CC BY-SA)"; "Audio: <audioCredit> · Wikimedia Commons" linking `https://commons.wikimedia.org/wiki/File:<file>`). AI extras: `extrasPolicy` → `generate` shows a quiet "Adding examples…" line and calls `generateEntryExtras` once per entry id per session. "AI-written entry" label when `source === "ai"`. Not-found state: "Not in the dictionary yet" + members' "Create entry" button (Decision 6).
- [ ] **Step 4:** typecheck, lint, `npm test`. Commit `feat(dictionary): toolbar, bubble, entry card and conjugation panel`.

### Task 7: Pet and companion shell

**Files:**
- Create: `src/components/companion/state.ts` + test (pure reducer and geometry), `companion-provider.tsx`, `pet-sprite.tsx`, `pet.tsx`, `companion-panel.tsx`
- Modify: `src/app/globals.css` (pet keyframes under `.companion-*`, all inside `@media (prefers-reduced-motion: no-preference)`)
- Modify: `src/app/(main)/layout.tsx`, `src/app/tcf/layout.tsx` (wrap children in `<CompanionProvider>` inside `AccessProvider`, render `<Pet />` once)

**Interfaces:**
- Produces (`state.ts`):
  ```ts
  export type PetMood = "idle" | "reach" | "hop" | "sleep" | "stroll";
  export type CompanionState = { sleeping: boolean; panelOpen: boolean; tab: "dictionary" | "ask"; mood: PetMood; ask: AskTarget | null };
  export type AskTarget = { questionId: string; chosen: number | null; revealed: boolean; locked: boolean };
  export type CompanionEvent = { type: "page"; ask: AskTarget | null; sleeping: boolean } | { type: "togglePanel" } | { type: "openPanel"; tab?: "dictionary" | "ask" } | { type: "closePanel" } | { type: "lookedUp" } | { type: "marked" } | { type: "settle" } | { type: "idleTimeout" };
  export function companionReducer(s: CompanionState, e: CompanionEvent): CompanionState;
  export function clampPosition(p: { x: number; y: number }, viewport: { w: number; h: number }, size: number): { x: number; y: number };
  export const PET_SIZE = 64;
  ```
  Rules: `sleeping` forces `panelOpen false`, `mood "sleep"` and ignores `togglePanel`/`openPanel`/`lookedUp`/`idleTimeout`; `page` with `ask: null` and `tab "ask"` switches the tab to `"dictionary"`; `lookedUp` → `reach`, `marked` → `hop`, `settle` → `idle`; `idleTimeout` → `stroll` only when idle and panel closed.
- Produces (context): `useCompanionPage(opts: { ask?: AskTarget | null; sleeping?: boolean })` (registers on mount, resets on unmount) and `useCompanion()` → `{ state, dispatch, openLookup(word: string, sentence: string | null, source: LookupSource | null): void, onMarked(listener: (lemma: string, kind: MarkKind) => void): () => void }`.

- [ ] **Step 1: Failing tests** (`state.test.ts`): sleeping ignores `openPanel` and `lookedUp`; `page` with sleeping closes an open panel; `page` with `ask: null` moves `tab` from `ask` to `dictionary`; `lookedUp` → `reach`, then `settle` → `idle`; `idleTimeout` while panel open stays `idle`; `clampPosition({x: 5000, y: -20}, {w: 1280, h: 800}, 64)` → `{ x: 1216, y: 0 }`.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** Build: `PetSprite` = the chosen mockup B SVG (logo body, two eyes that blink, dew-drop arm, red flower), colours from tokens (`fill-primary`, the logo red via a new `--brand-flower` token if none exists), `data-mood` drives CSS animations (reach = arm rotates toward the selection side; hop; sleep = eyes closed + `z z`, greyed). `Pet`: fixed, default bottom-right (`right 24px, bottom 24px`), pointer-drag with a 4 px threshold (drag ≠ click), position saved in `localStorage` key `sundew.pet.position` (wrapped in try/catch), clamped on load and resize, hidden below `md`. Click → `togglePanel`. Idle stroll: 45 s without pointer/key activity, no `audio` element playing, panel closed → `idleTimeout` (walks along the bottom edge and back, then `settle`). ⌘K / Ctrl+K → `openPanel("dictionary")` and focus the input. `CompanionPanel`: anchored to the pet (opens toward the screen centre), tabs `Dictionary` / `Ask` (Ask only when `state.ask`), Dictionary = input + `EntryCard`; Ask = `TutorPanel` with the target, or the members-only line from today's locked `TutorDock` when `locked`. The selection toolbar/bubble from Task 6 are rendered by the provider; both are suppressed while `sleeping`.
- [ ] **Step 4:** typecheck, lint, `npm test`. Commit `feat(companion): Sundew pet with dictionary and Ask panel`.

### Task 8: Wire the pages

**Files:**
- Modify: `src/app/tcf/_components/drill-runner.tsx`, `answer-details.tsx`, `exam-runner.tsx`, `src/app/(main)/documents/[id]/_components/reader-client.tsx`, `src/app/(main)/review/session/_components/notebook-review-runner.tsx`, `src/app/(main)/vocabulary/review/_components/gap-review-runner.tsx`
- Delete: `src/app/tcf/_components/tutor-dock.tsx`, `src/app/tcf/_components/mark-gap-floater.tsx`, `src/components/word-lookup-popover.tsx`; remove `markTcfVocabGap` (Task 4) and any now-unused imports

**Interfaces:**
- Consumes: `useCompanionPage`, `useCompanion` (Task 7); `data-dict-source` / `data-dict-skill` (Task 6).

- [ ] **Step 1:** Drill: replace `<TutorDock …>` with `useCompanionPage({ ask: { questionId: q.id, chosen: chosen ?? null, revealed: showAnswer, locked: sampleOnly } })`; replace each `<MarkGapFloater skill questionId>` wrapper with `<div data-dict-source={`tcf:${q.id}`} data-dict-skill={skill}>`. Same in `answer-details.tsx` (keep its `markGaps` prop meaning: no attributes when false).
- [ ] **Step 2:** Exam: `useCompanionPage({ sleeping: !finished, ask: finished ? { …, revealed: true, locked: sampleOnly } : null })`; French text gets `data-dict-source` only when `finished`.
- [ ] **Step 3:** Reader: remove `WordLookupPopover`; `<article data-dict-source={`reading:${doc.id}`}>`; keep the session sidebar's saved words by subscribing to marks: `useCompanion().onMarked((lemma, kind) => { if (kind === "save") setSavedWords(…) })` in an effect, unsubscribing on unmount.
- [ ] **Step 4:** Notebook review: `useCompanionPage({ ask: card.sourceQuestionId ? { questionId: card.sourceQuestionId, chosen: null, revealed: true, locked: false } : null })` (page is member-or-sample; pass the runner's existing locked flag if it has one). Card text gets `data-dict-source={card.sourceQuestionId ? `tcf:${card.sourceQuestionId}` : "none"}`. Gap review: `data-dict-source="none"` on the card's sentence (look-up only).
- [ ] **Step 5:** Delete the three old components and dead code; `npm test`, typecheck, lint (fix the guard tests that named removed exports). Commit `feat(companion): wire drill, exam, reader and review pages`.

### Task 9: Docs and browser verification

**Files:**
- Modify: `docs/superpowers/specs/2026-09-05-sundew-playful-minimal-design.md` (replace "must not introduce … a new mascot" with the pet exception: built from the logo geometry, still during tasks, see the 2026-11-30 spec), `CLAUDE.md` (UI conventions: one line on the companion and `data-dict-source`)

- [ ] **Step 1:** Edit the docs. Commit `docs: allow the Sundew pet companion`.
- [ ] **Step 2:** Browser pass on the dev server (check for an existing one on :3000 first), desktop width, as admin, member and guest. Record each as pass/fail with a screenshot:
  1. Drill question: select `dégustait`-like word → toolbar → Look up → bubble with form analysis, surface stat, senses, AI extras appear (member) / no spinner (guest); Mark → Inconnu → gap appears in Vocabulary review count.
  2. Conjugation panel opens, the looked-up form is highlighted, "common tenses" toggle works.
  3. ⌘K opens the panel; typing `taste` finds `déguster`/`goûter`; typing a nonsense word shows "Not in the dictionary yet" (+ Create entry for members only).
  4. Ask tab on a drill question streams a tutor answer; on the dashboard there is no Ask tab.
  5. Exam running: pet asleep, ⌘K and selection do nothing; after finishing, Ask works.
  6. Reader: Save adds the word to the session sidebar.
  7. Pet drag, reload keeps position; `prefers-reduced-motion` (emulate) → no animation.
- [ ] **Step 3:** Paste the pass/fail list and screenshots to the author. Fix failures (test first where the fix is in a pure module), then commit.
