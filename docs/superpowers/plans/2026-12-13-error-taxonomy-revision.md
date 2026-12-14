# Error Taxonomy Revision Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 37-leaf writing-error taxonomy with the approved 38-leaf version: one use-when rule per leaf, the global classification rules in the feedback prompt, and existing rows migrated.

**Architecture:** `src/lib/taxonomy.ts` stays the single source of truth. The shape of `ERROR_TAXONOMY` does not change (subcategory key → label string), because four call sites read labels with a `Record<string, string>` cast. The new data sits next to it in typed maps. A custom Drizzle migration moves stored keys; a tracked eval script measures labelling before and after.

**Tech Stack:** TypeScript, Next.js server actions, Drizzle ORM + postgres.js, `node:test` via `tsx --test`, Nebius chat through `getChatAI`.

**Spec:** `docs/superpowers/specs/2026-12-13-error-taxonomy-revision-design.md`

## Global Constraints

- The 9 category keys, their labels and `CATEGORY_COLORS` do not change.
- Exactly 38 leaves, with the keys, categories and labels in the spec's tables. Retired keys: `conjugation_present`, `conjugation_passe_compose`, `article_noun_mismatch`, `adjective_position`, `stressed_pronoun`, `anglicism`, `cedilla`, `liaison_elision`.
- Leaf rule text and the 7 global rules are copied from the spec, without paraphrase.
- `DATABASE_URL` in `.env` is **production**. `npm run db:init` and `npm run db:seed-rules` write to it: ask the user before running either. `npm run sample:check` rolls back and is safe.
- Commit messages: plain conventional commits. **Do not add `Co-Authored-By` or "Generated with" trailers** (project rule in CLAUDE.md).
- Before release, all three pass: `npm run typecheck`, `npm run lint`, `npm test`.
- The eval uses Nebius only. About 45 calls × ~4k tokens per run, two runs; no cost confirmation is needed for Nebius.

## Review Focus

1. **Feedback written by the old deployment after the migration** keeps retired keys and would show the raw key as its label. Deploy first, then migrate (Task 5 order), and re-check with the verification query.
2. **`writing_tasks.target_grammar` holding two retired keys that map to one leaf** (`conjugation_present` + `conjugation_passe_compose`) must become one `verb_form`, not two. Covered by the Task 5 verification query.
3. **A rule row deleted by the migration but not yet re-seeded** leaves `errors.rule_id` pointing at nothing. Run `db:seed-rules` right after `db:init`; the verification query counts orphan rule ids.
4. **Seed data drifting from the taxonomy** (a leaf with no rule row, or a stale row). Task 4 makes `seed-rules.ts` refuse to run unless its ids equal the 38 leaves.
5. **The longer prompt making the model mislabel or drop errors** that it used to catch. Task 3 compares hit and not-flagged counts with the Task 1 baseline before the change ships.

---

### Task 1: Labelling eval and baseline

**Files:**
- Create: `scripts/eval-error-taxonomy.ts`
- Create: `scripts/eval-error-taxonomy.cases.json`

**Interfaces:**
- Consumes: `generateFeedback(taskPrompt, targetWords, targetGrammar, level, contentFr)` from `src/lib/ai/feedback.ts` (unchanged signature).
- Produces: `npx tsx scripts/eval-error-taxonomy.ts`, which prints one line per miss and a summary line `hit H · wrong leaf W · not flagged N · failed F · of T`.

- [ ] **Step 1: Write the cases file.** It is a JSON array of `{ "id": string, "text": string, "wrong": string, "expect": string, "legacy": string | null }`.
  - `text` is one or two natural French sentences with **exactly one** deliberate error.
  - `wrong` is the erroneous substring as written.
  - `expect` is a new-taxonomy leaf.
  - `legacy` is the old leaf that corresponds (from the spec's change map), or `null` for the four new leaves. Unchanged leaves use their own key.

  Cover every one of the 38 leaves at least once, built from the spec's examples. Add these tie-break cases:

  | id | text contains | expect |
  |---|---|---|
  | `rule2-valid-other-tense` | *Je voudrai un café, s'il vous plaît.* | `futur_vs_conditionnel` |
  | `rule2-invalid-form` | *Il faut qu'il alle chez le médecin.* | `verb_form` |
  | `rule3-er-e` | *Hier, j'ai manger avec Paul.* | `er_e_ez_confusion` |
  | `rule4-homophone` | *Je ne sais pas ou il habite.* | `homophone` |
  | `rule4-accent` | *C'est tres loin.* | `accent` |
  | `rule5-gender` | *La problème est simple.* | `noun_gender` |
  | `rule5-determiner` | *Je vais chez sa amie Julie.* | `determiner_form` |
  | `rule6-phrase` | *Je suis 20 ans.* | `translation_interference` |
  | `rule7-pronoun-place` | *Je veux le ne pas voir.* | `object_pronoun` |

- [ ] **Step 2: Implement the script** `scripts/eval-error-taxonomy.ts`. Load `.env` with `dotenv` as `scripts/seed-rules.ts` does. For each case, call `generateFeedback("Free writing practice.", [], [], "B1", text)`, with at most 4 calls in flight.
  - Compare text after NFC normalisation and lowercasing. Find the error whose `original` contains `wrong`, or is contained in it.
  - **hit**: that error's `subcategory` equals `expect`, or equals `legacy` when `legacy` is non-null.
  - **wrong leaf**: the error was found but has another subcategory. Print `id expected X got Y`.
  - **not flagged**: no error matches. Print `id not flagged`.
  - **failed**: the call threw. Print `id failed: <message>`.

  End with the summary line and exit 0.

- [ ] **Step 3: Run the baseline on the current taxonomy**

  Run: `npx tsx scripts/eval-error-taxonomy.ts`
  Expected: one summary line with `of T` equal to the number of cases. Put the summary line in your task report; Task 3 compares against it. Most cases with `legacy: null` should show up as wrong leaf, because the old taxonomy has no home for them.

- [ ] **Step 4: Commit**

```bash
git add scripts/eval-error-taxonomy.ts scripts/eval-error-taxonomy.cases.json
git commit -m "test(feedback): add an error-taxonomy labelling eval"
```

### Task 2: The 38-leaf taxonomy and its compile-time consumers

**Files:**
- Modify: `src/lib/taxonomy.ts`
- Modify: `src/lib/grammar-outline.ts:42-125`
- Modify: `src/lib/actions/conjugation.ts:61-71` (the `ERROR_SUBCATEGORY_TENSES` map) and its lookup near line 138
- Test: `src/lib/taxonomy.test.ts`

**Interfaces:**
- Produces, from `src/lib/taxonomy.ts`:
  - `ERROR_TAXONOMY`: same shape as today, with the 38 spec leaves and labels.
  - `SUBCATEGORY_RULES: Record<ErrorSubcategory, string>`: each value is the spec's "Use when" text, then ` Example: ` and the spec's example cell. For leaves the spec lists without a table row (the four Prepositions leaves, `negation_structure`, `question_formation`), write a one-line rule in the same style from the spec's prose and the old label.
  - `CLASSIFICATION_RULES: readonly string[]`: the 7 global rules from the spec, verbatim, without numbers.
  - `RETIRED_SUBCATEGORIES: Record<string, { category: ErrorCategory; subcategory: ErrorSubcategory }>`: the 8 entries of the spec's change map. Each retired key maps to the new key and the new key's category; `adjective_position` maps to `Syntax`.
  - `ErrorCategory`, `ErrorSubcategory` and `ALL_SUBCATEGORIES`: unchanged names and types.

- [ ] **Step 1: Write the failing test** `src/lib/taxonomy.test.ts`, in the style of `src/lib/navigation.test.ts`:

```ts
test("38 leaves in the 9 unchanged categories, keys unique", () => {
  assert.deepEqual(Object.keys(ERROR_TAXONOMY), ["Grammar", "GenderAgreement", "Articles", "Prepositions", "Pronouns", "NegationQuestion", "Vocabulary", "Orthography", "Syntax"]);
  assert.equal(ALL_SUBCATEGORIES.length, 38);
  assert.equal(new Set(ALL_SUBCATEGORIES.map((s) => s.subcategory)).size, 38);
});

test("every leaf has a rule and there are 7 classification rules", () => {
  for (const { subcategory } of ALL_SUBCATEGORIES) assert.ok(SUBCATEGORY_RULES[subcategory as ErrorSubcategory].length > 20, subcategory);
  assert.equal(CLASSIFICATION_RULES.length, 7);
});

test("every retired key maps to a live leaf in the stated category", () => {
  assert.equal(Object.keys(RETIRED_SUBCATEGORIES).length, 8);
  for (const [old, to] of Object.entries(RETIRED_SUBCATEGORIES)) {
    assert.ok(!ALL_SUBCATEGORIES.some((s) => s.subcategory === old), `${old} is still a leaf`);
    assert.ok(to.subcategory in ERROR_TAXONOMY[to.category].subcategories, old);
  }
});
```

- [ ] **Step 2: Run it to verify it fails**

  Run: `npx tsx --test src/lib/taxonomy.test.ts`
  Expected: FAIL. `SUBCATEGORY_RULES`, `CLASSIFICATION_RULES` and `RETIRED_SUBCATEGORIES` are not exported.

- [ ] **Step 3: Rewrite `src/lib/taxonomy.ts`** with the exports above. Update the header comment: 38 leaves, mutual exclusivity held by `SUBCATEGORY_RULES` and `CLASSIFICATION_RULES`, and a pointer to the spec.

- [ ] **Step 4: Remap `src/lib/grammar-outline.ts`.** `tsc` flags every retired key. Set these entries exactly:
  - `plural-of-nouns` → `["noun_plural"]`
  - `definite-and-indefinite-articles` → `["definite_vs_indefinite", "determiner_form"]`
  - `adjective-position` → `["word_order"]`
  - `possessive-adjectives`, `demonstrative-adjectives` → `["determiner_form"]`
  - `comparative-and-superlative` → `["comparison"]`
  - `relative-pronouns-qui-que-ou`, `relative-pronoun-dont-lequel` → `["relative_pronoun"]`
  - `stressed-pronouns`, `demonstrative-pronouns`, `possessive-pronouns` → `["pronoun_form"]`
  - `present-tense-regular`, `present-tense-irregular`, `subjunctive-formation`, `imperative` → `["verb_form"]`
  - `pronominal-verbs` → `["verb_form", "auxiliary_choice"]`
  - `passe-compose-with-avoir` → `["verb_form", "auxiliary_choice", "er_e_ez_confusion"]` (an implementation call, not in the spec: *j'ai manger* is a passé composé error)
  - `passe-compose-with-etre` → `["verb_form", "auxiliary_choice", "past_participle_agreement"]`

  The `grammar_points` table has 0 rows, so no stored data follows.

- [ ] **Step 5: Update `ERROR_SUBCATEGORY_TENSES` in `src/lib/actions/conjugation.ts`.**
  - Type it as `Partial<Record<ErrorSubcategory, DrillTense[]>>`, so retired keys fail to compile.
  - Replace the two `conjugation_*` entries with `verb_form: ["présent", "passé composé"]` and add `er_e_ez_confusion: ["passé composé"]`.
  - At the lookup near line 138, index with `err.subcategory as ErrorSubcategory`.

- [ ] **Step 6: Run the tests and the type check**

  Run: `npx tsx --test src/lib/taxonomy.test.ts && npm run typecheck`
  Expected: 3 tests pass; `tsc` reports no errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/taxonomy.ts src/lib/taxonomy.test.ts src/lib/grammar-outline.ts src/lib/actions/conjugation.ts
git commit -m "feat(taxonomy): revise writing errors to 38 leaves with use-when rules"
```

### Task 3: Teach the feedback prompt the rules, then measure

**Files:**
- Modify: `src/lib/ai/feedback.ts:52-77` (the `subcategoryList` and the system prompt lines that use it)

**Interfaces:**
- Consumes: `ALL_SUBCATEGORIES`, `SUBCATEGORY_RULES` and `CLASSIFICATION_RULES` (Task 2); the eval script (Task 1).
- Produces: no new export. `generateFeedback` keeps its signature and `FeedbackSchema`.

- [ ] **Step 1: Replace the inline leaf list.**
  - Build one line per leaf: `- ${subcategory} (${category}: ${label}): ${SUBCATEGORY_RULES[subcategory]}`.
  - Replace the prompt line `subcategory must be exactly one of these leaf IDs: …` with `subcategory must be exactly one of the leaf IDs below; use each only as its rule says:`, the leaf lines, then `When more than one leaf seems to fit:` and `CLASSIFICATION_RULES` as a numbered list.
  - Keep the `category` and `rule_id` lines as they are.

- [ ] **Step 2: Run the type check and lint**

  Run: `npm run typecheck && npm run lint`
  Expected: no errors.

- [ ] **Step 3: Run the eval on the new taxonomy**

  Run: `npx tsx scripts/eval-error-taxonomy.ts`
  Expected: hits ≥ the baseline's, and not-flagged ≤ the baseline's + 2. Show the user both summary lines. If one leaf misses in 2 or more cases, report the miss lines to the user before changing that leaf's rule text: the text comes from the approved spec.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ai/feedback.ts
git commit -m "feat(feedback): give the model a rule per error leaf and tie-break rules"
```

### Task 4: Rules knowledge base for 38 leaves

**Files:**
- Modify: `scripts/seed-rules.ts`

**Interfaces:**
- Consumes: `ALL_SUBCATEGORIES` and `ERROR_TAXONOMY` (Task 2).
- Produces: `npm run db:seed-rules`, which upserts one `rules` row per leaf (`id = subcategory`) and prints `inserted I · updated U`.

- [ ] **Step 1: Update `SEEDS`.**
  - Remove the 8 retired ids.
  - Add rows for `verb_form`, `er_e_ez_confusion`, `noun_plural`, `determiner_form`, `relative_pronoun`, `pronoun_form`, `translation_interference`, `elision` and `comparison`.
  - Rewrite `descriptionEn` and `examples` for the leaves whose definition narrowed or widened: `subjonctif_basic`, `tense_choice`, `wrong_word`, `accent`, `homophone`, `word_order`.
  - Each row's `name` is the leaf's label from `ERROR_TAXONOMY`, and its `category` is the leaf's category.

- [ ] **Step 2: Guard against drift.** Before connecting to the database, `main()` checks that the set of `SEEDS` ids equals the set of `ALL_SUBCATEGORIES` keys. If not, it throws an error naming the missing and extra ids.

- [ ] **Step 3: Upsert instead of skipping.** Replace the existence check with `db.insert(rules).values(seed).onConflictDoUpdate({ target: rules.id, set: { category, subcategory, name, descriptionEn, examples } })`. Count inserted vs updated from whether the id existed before.

- [ ] **Step 4: Check the guard without touching the database**

  Run: `npm run typecheck && DATABASE_URL=postgres://check@127.0.0.1:1/none npx tsx scripts/seed-rules.ts`
  dotenv does not override a variable that is already set, so this cannot reach production.
  Expected: no "missing/extra ids" error; the script fails only with a connection error (`ECONNREFUSED`). Do **not** run it with the real `.env` value here.

- [ ] **Step 5: Commit**

```bash
git add scripts/seed-rules.ts
git commit -m "feat(rules): seed one rule per revised error leaf and keep rows in sync"
```

### Task 5: Migrate stored keys and the sample workspace

**Files:**
- Create: `drizzle/0049_error_taxonomy_v2.sql` (via `npx drizzle-kit generate --custom --name=error_taxonomy_v2`; keep the generated journal entry in `drizzle/meta/`)
- Modify: `src/lib/sample-workspace/fixtures/workspace.json`

**Interfaces:**
- Consumes: the change map (Task 2's `RETIRED_SUBCATEGORIES`, written out in SQL).
- Produces: a database with no retired keys in `errors.subcategory`, `errors.rule_id`, `writing_tasks.target_grammar` or `rules.id`.

- [ ] **Step 1: Generate the empty custom migration** and fill it with these four statements, separated by `--> statement-breakpoint`. This SQL is given in full because the order-preserving dedupe is easy to get wrong:

```sql
UPDATE "errors" SET
  "category" = CASE "subcategory"
    WHEN 'adjective_position' THEN 'Syntax'
    ELSE "category" END,
  "subcategory" = CASE "subcategory"
    WHEN 'conjugation_present' THEN 'verb_form'
    WHEN 'conjugation_passe_compose' THEN 'verb_form'
    WHEN 'article_noun_mismatch' THEN 'determiner_form'
    WHEN 'adjective_position' THEN 'word_order'
    WHEN 'stressed_pronoun' THEN 'pronoun_form'
    WHEN 'anglicism' THEN 'translation_interference'
    WHEN 'cedilla' THEN 'accent'
    WHEN 'liaison_elision' THEN 'elision' END
WHERE "subcategory" IN ('conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision');
--> statement-breakpoint
UPDATE "errors" SET "rule_id" = CASE "rule_id"
    WHEN 'conjugation_present' THEN 'verb_form'
    WHEN 'conjugation_passe_compose' THEN 'verb_form'
    WHEN 'article_noun_mismatch' THEN 'determiner_form'
    WHEN 'adjective_position' THEN 'word_order'
    WHEN 'stressed_pronoun' THEN 'pronoun_form'
    WHEN 'anglicism' THEN 'translation_interference'
    WHEN 'cedilla' THEN 'accent'
    WHEN 'liaison_elision' THEN 'elision' END
WHERE "rule_id" IN ('conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision');
--> statement-breakpoint
UPDATE "writing_tasks" wt SET "target_grammar" = (
  SELECT coalesce(jsonb_agg(k ORDER BY first_pos), '[]'::jsonb) FROM (
    SELECT CASE e.value
        WHEN 'conjugation_present' THEN 'verb_form'
        WHEN 'conjugation_passe_compose' THEN 'verb_form'
        WHEN 'article_noun_mismatch' THEN 'determiner_form'
        WHEN 'adjective_position' THEN 'word_order'
        WHEN 'stressed_pronoun' THEN 'pronoun_form'
        WHEN 'anglicism' THEN 'translation_interference'
        WHEN 'cedilla' THEN 'accent'
        WHEN 'liaison_elision' THEN 'elision'
        ELSE e.value END AS k,
      min(e.ord) AS first_pos
    FROM jsonb_array_elements_text(wt."target_grammar") WITH ORDINALITY AS e(value, ord)
    GROUP BY 1
  ) s)
WHERE wt."target_grammar" ?| array['conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision'];
--> statement-breakpoint
DELETE FROM "rules" WHERE "id" IN ('conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision');
```

- [ ] **Step 2: Update the fixture.** In `workspace.json`:
  - Replace every `"liaison_elision"` with `"elision"` (8 occurrences in `subcategory`, `rule_id` and `ruleId`).
  - Replace every `"conjugation_passe_compose"` with `"verb_form"` (5 occurrences).
  - Change the one `targetGrammar` array `["conjugation_present", "conjugation_passe_compose", "adjective_agreement"]` to `["verb_form", "adjective_agreement"]`.

  Check: `grep -cE '"(conjugation_present|conjugation_passe_compose|liaison_elision|article_noun_mismatch|adjective_position|stressed_pronoun|anglicism|cedilla)"' src/lib/sample-workspace/fixtures/workspace.json` prints `0`.

- [ ] **Step 3: Check the sample workspace seeds and rolls back**

  Run: `npm run sample:check`
  Expected: the seeded table and deletion succeed, and it prints no "unknown keys" warning.

- [ ] **Step 4: Run the full checks**

  Run: `npm run typecheck && npm run lint && npm test`
  Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add drizzle/0049_error_taxonomy_v2.sql drizzle/meta src/lib/sample-workspace/fixtures/workspace.json
git commit -m "feat(taxonomy): migrate stored errors, tasks and rules to the revised leaves"
```

- [ ] **Step 6: Production rollout. Ask the user before each command.** Order matters: deploy first, so the old code never writes retired keys after the migration.
  1. The user pushes or merges to `main`; Vercel deploys.
  2. Once the deploy is live: `npm run db:init` (applies 0049 to production).
  3. Immediately after: `npm run db:seed-rules`. Expected: `inserted 9 · updated 29`.
  4. Verification query (read-only), each count expected `0`:
     - rows in `errors` whose `subcategory` or `rule_id` is a retired key;
     - `writing_tasks` whose `target_grammar ?|` the retired keys, or whose array has a duplicate element;
     - `errors.rule_id` values with no `rules` row;
     - `rules` row count ≠ 38.

  Show the user the counts.
