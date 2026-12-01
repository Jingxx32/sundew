# Dictionary Data Pipeline Implementation Plan (Plan 1 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill two shared tables, `dictionary_entries` and `dictionary_forms`, with Wiktionary entries for every lemma in the TCF bank, tag each with its TCF stats, and AI-fill a 50-lemma pilot for the author to review.

**Architecture:** Pure parsing modules under `src/lib/dictionary/` (Wiktionary record → entry/forms, bank text → words, AI fill request/response), each unit-tested with real sample records. Local scripts under `scripts/dictionary/` stream the kaikki.org JSONL over HTTPS (nothing saved to disk), read the bank from `DATABASE_URL`, and write in one transaction. The AI fill runs real-time for the pilot; the batch full run is the last task and waits for the author's approval of the pilot.

**Tech Stack:** TypeScript, Drizzle + postgres.js, `tsx --test` (node:test), zod, OpenAI SDK against Nebius (`getChatAI`).

**Spec:** `docs/superpowers/specs/2026-11-30-pet-dictionary-design.md` (section "1. Dictionary data"). Plans 2 (dictionary UI) and 3 (pet + Ask) are written after the pilot review.

## Global Constraints

- Branch: create `feat/dictionary-data` from `main`; commit the spec and this plan as the first commit.
- Commits: plain conventional-commit messages, **no `Co-Authored-By` / "Generated with" trailers** (CLAUDE.md).
- New tables: `uuid` PK `defaultRandom()`, `timestamp(..., { withTimezone: true })`; no `user_id` (shared data).
- Data lives only in the database. Never commit Wiktionary dumps, bank-derived word lists or pilot output; local outputs go to `data/dictionary/` (already gitignored).
- Nothing large on the author's disk: the importer streams `https://kaikki.org/dictionary/French/kaikki.org-dictionary-French.jsonl` (593 MB, last modified 2026-10-30) and never writes it to a file.
- Exam text never goes into an AI prompt or an entry; the bank is read only to extract words and count questions.
- AI: `getChatAI("enrich")`, `MODELS.enrich`, `...REASONING`. Pricing for estimates: $0.30 input / $1.20 output per 1M tokens; batch = 50 %.
- Every script run prints `processed / succeeded / failed` counts.
- Verification for each task: `npm test`, `npm run typecheck`, `npm run lint`.

## Real-data findings (from a 3 MB sample, 783 records, all `lang_code: "fr"`)

The parser must handle each of these; tests use real records copied from the sample.

1. **Homographs are separate records** keyed by `word` + `pos` + `etymology_number` (`livre` noun m = book, `livre` noun f = pound, `livre` verb = form of `livrer`).
2. **Gender** is in `head_templates[0].args["1"]` (`"m"`, `"f"`, also `"mf"`/`"m-p"` etc.); senses also carry `masculine`/`feminine` tags.
3. **Form-of records** (~20 %): senses with `form_of: [{ word }]` and grammatical `tags`; glosses like `["inflection of livrer:", "first/third-person singular present indicative/subjunctive"]`. `alt_of` marks spelling variants.
4. **A lemma's own `forms`** include full verb conjugations (`source: "conjugation"`, ~62 rows for `abhorrer`) plus metadata rows to drop: tags containing `table-tags`, `inflection-template`, or `multiword-construction`.
5. **Sounds:** several `ipa` rows; audio rows with `audio` (file name), `ogg_url`, `mp3_url`, `tags`/`note` (region); also `homophone`/`rhymes` rows to ignore.
6. **Senses:** `glosses` is a path (parent → child; use the last), `tags` (colloquial, slang, vulgar, archaic, obsolete, literary, Louisiana, abbreviation…), `examples` with `type` `example` | `quotation` (quotations carry `ref`, are long and literary), translations in `english`.
7. **Synonyms** at entry level and sense level (`{ word }`).
8. **POS values to skip:** `name`, `character`, `symbol`, `prefix`, `suffix`, `proverb`. Production bank measurement: 2,028 questions → ~14,700 forms → ~9,400 lemmas (rough).

## Review Focus

1. **Typographic apostrophes and elision** (`l’homme`, `qu’il`, `aujourd’hui`): words must come out as `homme`, `il`, `aujourd'hui`. Test in Task 3.
2. **OCR-joined sentences** (`problèmes.Et donc`) must split into `problèmes`, `et`, `donc`. Test in Task 3.
3. **A form shared by several lemmas** (`livre` → noun m, noun f, verb `livrer`) must count toward every matching entry, not just the first. Test in Task 4.
4. **Re-running the import must not erase AI extras** already written. Test in Task 4 (`IMPORT_UPDATE_COLUMNS`).
5. **A failed or malformed AI answer for one lemma** must not stop the run or write a partial entry; a re-run fills only lemmas still missing extras. Tests in Task 5.

---

### Task 1: Schema for the shared dictionary tables

**Files:**
- Create: `src/lib/dictionary/types.ts`
- Modify: `src/lib/db/schema.ts` (append after the TCF tables)
- Create: `drizzle/00xx_dictionary.sql` (generated)
- Modify: `src/lib/account/owned-tables.test.ts` (shared-table list)

**Interfaces:**
- Produces (`src/lib/dictionary/types.ts`):
  ```ts
  export const DICT_POS = ["noun", "verb", "adj", "adv", "pron", "prep", "conj", "det", "article", "intj", "num", "phrase", "prep_phrase", "contraction", "particle"] as const;
  export type DictPos = (typeof DICT_POS)[number];
  export type DictExample = { fr: string; en: string | null };
  export type DictSense = { gloss: string; tags: string[]; examples: DictExample[]; synonyms: string[] };
  export type DictAudio = { url: string; file: string; region: string | null };
  export type DictAiExtras = { senseOrder: number[]; examples: DictExample[]; collocations: DictExample[]; synonyms: string[] };
  export type DictEntrySource = "wiktionary" | "ai";
  ```
- Produces (schema): `dictionaryEntries` (`dictionary_entries`) with columns `id`, `lemma`, `pos`, `etymology` (integer, not null, default 0), `gender` (text, nullable), `ipa`, `audio` (jsonb `DictAudio[]`, default `[]`), `senses` (jsonb `DictSense[]`), `synonyms`, `derived` (jsonb `string[]`, default `[]`), `tcfFirstLevel` (`tcfLevelEnum`, nullable), `tcfQuestionCount` (integer, default 0), `source` (text, default `'wiktionary'`), `aiExtras` (jsonb `DictAiExtras`, nullable), `aiModel`, `aiFilledAt` (timestamptz, nullable), `createdAt`, `updatedAt`; unique index on `(lemma, pos, etymology)`, index on `lemma`.
  `dictionaryForms` (`dictionary_forms`): `id`, `form` (text), `entryId` (uuid → `dictionary_entries.id`, on delete cascade), `description` (text, `"dictionary form"` for the lemma itself); unique index on `(form, entry_id, description)`, index on `form`.

- [ ] **Step 1:** Create branch `feat/dictionary-data` from `main`; commit the spec and this plan: `docs: pet and dictionary design + data pipeline plan`.
- [ ] **Step 2: Write the failing test.** In `owned-tables.test.ts`, add `"dictionary_entries"` and `"dictionary_forms"` to the "not shared or auth tables" list (the `assert.ok(!owned.has(name))` loop).
- [ ] **Step 3:** Run `npm test` — expected: still passes (tables absent ⇒ not owned). Then add the types file and the two tables to `schema.ts`.
- [ ] **Step 4:** `npm run db:generate`; open the generated SQL and confirm only `CREATE TABLE` / `CREATE INDEX` statements for the two tables.
- [ ] **Step 5:** `npm test && npm run typecheck && npm run lint` — all pass. Do **not** run `db:init` against production yet (Task 6 does).
- [ ] **Step 6:** Commit: `feat(dictionary): shared dictionary tables`.

### Task 2: Wiktionary record parser

**Files:**
- Create: `src/lib/dictionary/wiktionary.ts`
- Create: `src/lib/dictionary/wiktionary.test.ts`
- Create: `src/lib/dictionary/fixtures/wiktionary-sample.jsonl` (6 real records: `livre` noun m, `livre` noun f, `livre` verb form-of, `chien` noun, `abhorrer` verb, one record with `pos: "name"`, copied from the live file; credit "kaikki.org / Wiktionary, CC BY-SA 4.0" in a comment at the top of the test file)

**Interfaces:**
- Consumes: `DictPos`, `DictSense`, `DictAudio` from Task 1.
- Produces:
  ```ts
  export type EntryDraft = { lemma: string; pos: DictPos; etymology: number; gender: string | null; ipa: string | null; audio: DictAudio[]; senses: DictSense[]; synonyms: string[]; derived: string[] };
  export type FormDraft = { form: string; lemma: string; pos: DictPos; description: string };
  export type ParsedRecord = { entry: EntryDraft | null; forms: FormDraft[] };
  export function parseWiktionaryRecord(raw: unknown): ParsedRecord | null; // null = skip record
  export function describeFormTags(tags: string[]): string;
  ```

- [ ] **Step 1: Write the failing tests** (`node:test`, records loaded from the fixture):
  - `livre` noun m → `entry.lemma === "livre"`, `pos === "noun"`, `gender === "m"`, `ipa === "/livʁ/"`, `audio[0].url` ends with `.mp3`, forms include `{ form: "livres", lemma: "livre", pos: "noun", description: "plural" }` and the lemma itself with `"dictionary form"`.
  - `livre` noun f → separate entry with `gender === "f"` and a different `etymology`.
  - `livre` verb (form-of) → `entry === null`; forms include `{ form: "livre", lemma: "livrer", pos: "verb", description: "first/third-person singular present indicative/subjunctive" }` (a form-of record's description is its last gloss) and a second form row for the imperative sense.
  - `abhorrer` → forms contain `"abhorrais"` and none whose form is `"no-table-tags"`, `"fr-conj-auto"` or contains `"+ past participle"`.
  - `pos: "name"` record → `null`.
  - A sense tagged `obsolete` or `archaic` is dropped; examples with `type: "quotation"` are dropped; examples on senses tagged `vulgar` or `slang` are dropped (sense kept).
  - `describeFormTags(["first-person","imperfect","indicative","singular"])` → `"imperfect indicative · 1st person singular"`.
- [ ] **Step 2:** `npm test` — expected FAIL (module missing).
- [ ] **Step 3:** Implement. Rules: skip unless `lang_code === "fr"` and `pos` maps into `DICT_POS` (`prep_phrase` from Wiktionary's `prep_phrase`); `etymology = etymology_number ?? 0`; gloss = last element of `glosses`; senses with `form_of` become forms (lemma = `form_of[0].word`), senses with `alt_of` are dropped; IPA = first `sounds[].ipa`; audio = sounds with `mp3_url` (`file` = `audio`, `region` = first tag or `note` or null), max 3; synonyms = entry + sense `synonyms[].word`, deduped; `derived[].word`; forms from `forms[]` minus metadata rows (see finding 4), description via `describeFormTags`; all `form`/`lemma` strings through `norm` from `src/lib/vocabulary/helpers.ts` after replacing `’` with `'`.
- [ ] **Step 4:** `npm test` — PASS; `npm run typecheck && npm run lint`.
- [ ] **Step 5:** Commit: `feat(dictionary): parse Wiktionary records into entries and forms`.

### Task 3: Bank word extraction

**Files:**
- Create: `src/lib/dictionary/bank-words.ts`
- Create: `src/lib/dictionary/bank-words.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function extractWords(text: string): string[]; // normalised, deduped, in order of first appearance
  export type BankQuestion = { level: "A1" | "A2" | "B1" | "B2" | "C1" | "C2"; texts: string[] };
  ```

- [ ] **Step 1: Write the failing tests:**
  - `extractWords("L’homme qu'il a vu… problèmes.Et donc")` → `["homme", "il", "a", "vu", "problèmes", "et", "donc"]`.
  - `extractWords("Aujourd’hui, c'est peut-être Marie.")` → `["aujourd'hui", "est", "peut-être", "marie"]`.
  - Tokens shorter than 2 letters except `a`, `à`, `y`, `ô` are dropped; digits are dropped: `extractWords("Il y a 3 ans à Lyon")` → `["il", "y", "a", "ans", "à", "lyon"]`.
- [ ] **Step 2:** `npm test` — FAIL.
- [ ] **Step 3:** Implement: normalise `’`/`‘` → `'`, NFC, lowercase; split on anything that is not a French letter, apostrophe or hyphen; strip the elision prefixes `l d j qu n s c m t jusqu lorsqu puisqu quoiqu` + `'`; trim leading/trailing `'` and `-`.
- [ ] **Step 4:** `npm test` — PASS; typecheck, lint.
- [ ] **Step 5:** Commit: `feat(dictionary): extract words from bank text`.

### Task 4: Import script (stream → parse → match bank → write)

**Files:**
- Create: `src/lib/dictionary/match.ts`, `src/lib/dictionary/match.test.ts`
- Create: `scripts/dictionary/import.ts`
- Modify: `package.json` (`"dict:import": "tsx scripts/dictionary/import.ts"`)

**Interfaces:**
- Consumes: `parseWiktionaryRecord`, `EntryDraft`, `FormDraft` (Task 2); `extractWords`, `BankQuestion` (Task 3); schema tables (Task 1).
- Produces:
  ```ts
  export type EntryKey = string; // `${lemma}|${pos}|${etymology}`
  export type TcfStats = { firstLevel: BankQuestion["level"]; questionCount: number };
  export function entryKey(e: Pick<EntryDraft, "lemma" | "pos" | "etymology">): EntryKey;
  export function matchBank(questions: BankQuestion[], entries: EntryDraft[], forms: FormDraft[]): { stats: Map<EntryKey, TcfStats>; unknown: Map<string, number> };
  export const IMPORT_UPDATE_COLUMNS: readonly string[]; // columns an import may overwrite on conflict
  ```

- [ ] **Step 1: Write the failing tests** in `match.test.ts`:
  - Two questions (A2 containing "livre", B1 containing "livres") with entries `livre` noun m, `livre` noun f and form-of `livre → livrer` (plus a `livrer` verb entry) → stats for **all three** entries; `livre|noun|1` has `firstLevel "A2"`, `questionCount 2`; `livrer|verb|0` has `questionCount 1`.
  - A word matched by no form or lemma ("zzkq") → in `unknown` with its count.
  - A question counts once per entry even if the word appears five times.
  - `IMPORT_UPDATE_COLUMNS` does not include `ai_extras`, `ai_model`, `ai_filled_at`, `source`, `created_at`.
- [ ] **Step 2:** `npm test` — FAIL.
- [ ] **Step 3:** Implement `matchBank` (index forms + lemmas by normalised string; hyphenated words try the whole word first, then each part).
- [ ] **Step 4:** `npm test` — PASS.
- [ ] **Step 5:** Implement `scripts/dictionary/import.ts` following the `write-tcf-explanations.ts` setup (dotenv `.env.local` then `.env`, `postgres` + `drizzle`). Flow:
  1. Load bank questions (`tcf_questions` join `tcf_sets`: `level`, `question_text`, `options`, `passage`, `transcript`).
  2. `fetch` the URL constant (overridable with `--url`; if it ends in `.gz`, pipe through `DecompressionStream("gzip")` and keep only `lang_code === "fr"`), decode with `TextDecoderStream`, split lines, `parseWiktionaryRecord` each; keep drafts in memory (run with `NODE_OPTIONS=--max-old-space-size=4096`). Nothing is written to disk.
  3. `matchBank`; keep entries that have stats plus every entry that is the lemma of a kept form-of; keep forms whose lemma entry is kept.
  4. `--dry-run`: print counts and 10 random kept entries as JSON, write `data/dictionary/unknown-words.txt` (word, count; sorted by count), no DB writes.
  5. Otherwise, one transaction: upsert entries on `(lemma, pos, etymology)` updating only `IMPORT_UPDATE_COLUMNS` (+ `updated_at`); delete then insert forms for the kept entries. If the stream fails at any point, nothing is written.
  6. Print: records read, records skipped, entries kept, forms kept, bank words matched / unknown, elapsed time.
- [ ] **Step 6:** `npm run typecheck && npm run lint`. Commit: `feat(dictionary): stream Wiktionary import matched to the TCF bank`.

### Task 5: AI fill (pilot, real-time)

**Files:**
- Create: `src/lib/dictionary/ai-fill.ts`, `src/lib/dictionary/ai-fill.test.ts`
- Create: `scripts/dictionary/fill.ts`
- Modify: `package.json` (`"dict:fill": "tsx scripts/dictionary/fill.ts"`)

**Interfaces:**
- Consumes: `DictAiExtras`, `DictSense` (Task 1); `dictionaryEntries` (Task 1).
- Produces:
  ```ts
  export const AiExtrasSchema: z.ZodType<DictAiExtras>; // examples ≤ 3, collocations ≤ 4, synonyms ≤ 5, senseOrder = permutation of sense indexes
  export function buildFillMessages(entry: { lemma: string; pos: string; gender: string | null; senses: DictSense[] }): { role: "system" | "user"; content: string }[];
  export function parseFill(raw: string, senseCount: number): DictAiExtras | null; // null on invalid JSON / schema / bad permutation
  export function pickPilot<T extends { tcfFirstLevel: string | null; pos: string }>(rows: T[], size: number): T[]; // round-robin over levels A1→C2, then pos
  ```

- [ ] **Step 1: Write the failing tests:**
  - `buildFillMessages` for `déguster` with two senses: user message contains both glosses; system message contains "new sentences" and "Do not invent meanings".
  - `parseFill` accepts a valid answer; returns `null` for non-JSON, for 4 examples, and for `senseOrder: [0, 0]` when `senseCount` is 2.
  - `pickPilot` on 60 rows spread over 6 levels with `size` 12 returns 2 rows per level.
- [ ] **Step 2:** `npm test` — FAIL.
- [ ] **Step 3:** Implement. Prompt rules (system): English glosses; examples are new, natural A2–B1 French sentences with English translations, 1–3 of them; collocations are genuine high-frequency phrases with English; synonyms only real French synonyms of the listed senses; `senseOrder` puts the most common modern sense first; "Do not invent meanings that are not in the senses given." Use `response_format: { type: "json_object" }` and validate with `AiExtrasSchema`.
- [ ] **Step 4:** `npm test` — PASS.
- [ ] **Step 5:** Implement `scripts/dictionary/fill.ts`: selects entries with `ai_filled_at is null` (`--pilot N` uses `pickPilot` over all such rows; `--limit N` otherwise), concurrency 5, one call each via `getChatAI("enrich")` / `MODELS.enrich` / `...REASONING`; on success writes `aiExtras`, `aiModel`, `aiFilledAt`; on failure logs the lemma and continues. Prints processed / succeeded / failed, summed `usage.prompt_tokens` and `usage.completion_tokens`, and a projection for all remaining unfilled entries at $0.30 / $1.20 per 1M (real-time) and half that (batch). Writes `data/dictionary/pilot.md`: per entry, lemma, POS, gender, IPA, TCF stats, first 3 Wiktionary senses, AI examples / collocations / synonyms.
- [ ] **Step 6:** typecheck, lint. Commit: `feat(dictionary): AI fill for learner examples, collocations and synonyms`.

### Task 6: Run the pipeline on production and review the pilot (gate)

No code. Cost of this task: ≈ $0.07.

- [ ] **Step 1:** `npm run db:init` (applies the Task 1 migration to `DATABASE_URL`); confirm with a `select count(*) from dictionary_entries` → 0.
- [ ] **Step 2:** `NODE_OPTIONS=--max-old-space-size=4096 npm run dict:import -- --dry-run`. Paste the counts and 3 of the sample entries to the author. Look at the top 50 of `data/dictionary/unknown-words.txt` and report what kinds of words they are (names, OCR breaks, missing forms).
- [ ] **Step 3:** If the dry run looks right, run without `--dry-run`; paste the counts. Check `pg_database_size` before and after and report the growth.
- [ ] **Step 4:** `npm run dict:fill -- --pilot 50`; paste counts, token totals and the projection.
- [ ] **Step 5:** Send `data/dictionary/pilot.md` to the author and **stop**. Plans 2 and 3 and Task 7 wait for the author's verdict on entry quality.

### Task 7: Full AI fill via Nebius batch (only after the author approves the pilot)

**Files:**
- Create: `scripts/dictionary/fill-batch.ts`
- Modify: `package.json` (`"dict:fill-batch": "tsx scripts/dictionary/fill-batch.ts"`)

**Interfaces:**
- Consumes: `buildFillMessages`, `parseFill` (Task 5).

- [ ] **Step 1:** Implement three subcommands: `submit` (build an in-memory JSONL of chat-completion requests for every entry with `ai_filled_at is null`, `custom_id` = entry id; upload with `files.create({ purpose: "batch" })`; `batches.create({ endpoint: "/v1/chat/completions", completion_window: "24h" })`; print the batch id), `status <id>`, `apply <id>` (download output, `parseFill` each line, write successes in chunks of 500, print processed / succeeded / failed; failed ids remain unfilled for a later real-time `dict:fill`). Nothing is written to the local disk.
- [ ] **Step 2:** typecheck, lint. Commit: `feat(dictionary): batch AI fill`.
- [ ] **Step 3:** State the projected cost from Task 6 to the author and get a yes; then `submit`, later `apply`; paste the counts.
