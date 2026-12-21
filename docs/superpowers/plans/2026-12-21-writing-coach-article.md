# Writing Coach Learner-Confirmed Article — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the coach's AI-written `part.draft` strings with an article that only the learner can change, plus a single code-computed word count.

**Architecture:** The article is a `jsonb` list on the session row, changed only by three no-AI server actions. The agent can call `suggest_sentence`, which only attaches suggestions to its own reply message. The snapshot shows the article to the model as read-only text, together with `articleWords`.

**Tech Stack:** Next.js server actions and a route handler, Drizzle (Postgres), Zod, `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-21-writing-coach-article-design.md`

## Global Constraints
- Article: at most 30 entries; each entry's `text` is trimmed and 1–600 characters.
- The word count everywhere is `articleWords(article) = countWords(texts.join(" "))`. `countWords` itself does not change.
- Targets: shown as 80–110 (from `taskCheck.wordTarget`); official range 60–120.
- The AI never writes the article. Article actions make no AI calls and charge no budget.
- Run all commands in the worktree `.claude/worktrees/coach-article` (branch `fix/coach-article`). Commit only when the user asks, with no Co-Authored-By trailer.
- The prod DB is the only DB. The migration only adds columns and backfills them, and leaves `idea_map.draft` in place so the deployed code keeps working. New code ignores `draft` and strips it when reading.

## Review Focus
1. A legacy session (drafts in `idea_map`, `article` backfilled) loads with its entries, and the model never sees `draft`. Test: `stripLegacyDrafts` (Task 1); the backfill SQL was dry-run read-only against prod.
2. A learner deletes an added entry: the suggestion's button comes back, because "added" is derived from `suggestionId` in the article. Test: `isSuggestionAdded` (Task 1).
3. The same suggestion is added twice, for example by a double tap: the second add is a no-op. Test in Task 1.
4. Adding a 31st entry, or text that is empty or only whitespace, is rejected with a `UserFacingError` message. Test in Task 1.
5. `finish_coaching` is called while the learner has deleted every entry of a part: it is rejected and the missing parts are named. Test: `partsMissingFromArticle` (Task 1).

---

### Task 1: Article model (pure functions) + tests
**Files:** Create `src/lib/tcf-writing/coach/article.ts`; Modify `src/lib/tcf-writing/coach/schemas.ts`; Test `src/lib/tcf-writing/coach/coach.test.ts`.

**Produces:**
- `type CoachArticleEntry = { id: string; partId: string | null; text: string; suggestionId: string | null }`
- `type CoachSuggestion = { id: string; partId: string; french: string }`
- `ARTICLE_MAX_ENTRIES = 30`, `ARTICLE_ENTRY_MAX_CHARS = 600`
- `articleWords(article: CoachArticleEntry[]): number`
- `addArticleEntry(article, entry: Omit<CoachArticleEntry,"id">, id: string, partOrder?: string[]): CoachArticleEntry[]` (inserts after its part's last entry, or before a later part); `moveArticleEntry(article, id, -1 | 1)`. Throws a `UserFacingError` when the article is full or the text is empty after trimming. Returns the article unchanged if `entry.suggestionId` is already present.
- `editArticleEntry(article, id, text): CoachArticleEntry[]` (same text checks; throws when the id is unknown), `removeArticleEntry(article, id): CoachArticleEntry[]`
- `isSuggestionAdded(article, suggestionId): boolean`
- `articleParagraphs(article): Array<{ partId: string | null; texts: string[] }>`: groups consecutive entries that share a `partId`
- `stripLegacyDrafts(ideaMap: unknown): IdeaMap | null`: removes `parts[].draft`
- `partsMissingFromArticle(ideaMap, article): string[]`
- schemas.ts: remove `draft` from `IdeaMapPartSchema`. Replace `LockSentenceArgsSchema` with `SuggestSentenceArgsSchema = { partId: 1–40, french: trimmed 1–600 }`. In `CoachStreamEvent`, the `idea_map` event loses `totalDraftWords`, and there is a new `{ type: "suggestion"; suggestion: CoachSuggestion }` (also accepted by `parseCoachEvents`).

- [ ] Step 1: Rewrite `coach.test.ts`. Drop the `totalDraftWords` test and `draft` in `SAMPLE_MAP`. Add:
  - `articleWords` on invented texts shaped like the real bug (40 → 47 once the lost sentence is kept)
  - Review Focus 1–5 tests
  - `articleParagraphs` merges `[opening, opening, main]` into 2 paragraphs
- [ ] Step 2: `npm test` → fails (module missing).
- [ ] Step 3: Implement `article.ts` and the schema changes. `article.ts` imports only `cefr`, `schemas` and `user-error`, so client components can use it.
- [ ] Step 4: `npm test` → pass.

### Task 2: Agent tools, prompt, route
**Files:** Modify `src/lib/ai/writing-coach.ts`, `src/lib/tcf-writing/coach/prompt.ts`, `src/app/api/tcf/writing/coach/route.ts`.
**Consumes:** Task 1.

- `CoachMutableState` gains `article: CoachArticleEntry[]` (read-only) and `suggestions: CoachSuggestion[]` (this turn's output). `CoachRunResult` gains `suggestions`.
- Tools:
  - `lock_sentence` becomes `suggest_sentence`. It keeps the attempted-part guard and the unknown-part check. It pushes `{ id: randomUUID(), partId, french }`, emits a `suggestion` event, and returns `{ ok, suggested: true, articleWords, wordsToTarget }`. Its description says the learner decides whether to add it.
  - `update_idea_map`: remove `draft` from the JSON schema and the draft-merge code; normalise `focusPartId: ""` to `null`.
  - `finish_coaching`: use `partsMissingFromArticle`, and return `articleWords` and `inOfficialRange`.
  - `wordsToTarget = max(0, wordTarget[0] - articleWords)`.
- prompt.ts:
  - Remove `totalDraftWords`.
  - `buildCoachMessages` takes `article`. The snapshot adds "Learner's article (N words, counted by code — quote only this number):" followed by numbered `[partId] text` lines, or "(empty)".
  - The rules replace the `lock_sentence` text with `suggest_sentence`, and add: "Never estimate or state a word count yourself; only quote the code's number from this snapshot or a tool result in this turn."
  - The stale reminder says `suggest_sentence`.
- route.ts: read `session.ideaMap` through `stripLegacyDrafts`, pass `session.article`, and save `suggestions: result.suggestions.length ? result.suggestions : null` on the assistant message.
- [ ] Step 1: Implement. Update the `staleFocusTurns` test's expected string in `coach.test.ts`.
- [ ] Step 2: `npx tsc --noEmit` fails until Task 3's schema columns exist. Do Task 3's schema step first if needed.

### Task 3: Schema, migration, server actions, DTO
**Files:** Modify `src/lib/db/schema.ts`, `src/lib/actions/tcf-writing-coach.ts`, `src/lib/access/guard-coverage.test.ts`; Create `drizzle/0061_*.sql` (generated) and append the backfill.

- schema.ts: `tcfWritingCoachSessions.article: jsonb("article").$type<CoachArticleEntry[]>().notNull().default([])`; `tcfWritingCoachMessages.suggestions: jsonb("suggestions").$type<CoachSuggestion[] | null>()`.
- `npm run db:generate`, then append a backfill `UPDATE` that builds `article` from `idea_map->'parts'` drafts, using `gen_random_uuid()::text` ids, `suggestionId` null and part order. It leaves `idea_map` untouched.
- DTO: replace `totalDraftWords` with `article: CoachArticleEntry[]` and `articleWords: number`. Messages gain `suggestions: CoachSuggestion[] | null`. `ideaMap` goes through `stripLegacyDrafts`.
- New exports, each `requireFeature("tcf")` + `requireTcfPractice()` + owner lookup + `assertTcfWritingTaskInScope`, status ≠ `abandoned`; each returns `{ article, articleWords }`:
  - `addCoachArticleEntry(sessionId: string, input: { suggestionId: string } | { text: string; partId: string | null })`: a `suggestionId` is looked up in this session's assistant messages
  - `editCoachArticleEntry(sessionId: string, entryId: string, text: string)`
  - `removeCoachArticleEntry(sessionId: string, entryId: string)`
- guard-coverage: add the three to the sample-scope test.
- [ ] Step 1: Implement; `npx tsc --noEmit && npx eslint src && npm test` → pass.
- [ ] Step 2: **Ask the user** before `npm run db:init` (it changes the prod DB).

### Task 4: UI
**Files:** Create `src/app/tcf/_components/writing-coach-article.tsx`; Modify `writing-coach-panel.tsx`, `writing-coach-kit.tsx`, `writing-bank-runner.tsx`.

- `WritingCoachArticle({ session, onArticleChange, readOnly? })`:
  - Header: "My article · N words", with the target 80–110 and "official 60–120". The count is `text-warning` below 60 and `text-success` within the target.
  - Body: paragraphs from `articleParagraphs` with the part role label. Each entry has edit (inline textarea, Save/Cancel) and delete buttons.
  - "+ Add my own sentence" opens an input. The new entry takes `partId` = the current focus part.
  - Errors are shown with `userErrorMessage`.
- Panel:
  - Remove the draft box from `IdeaMapCard` and the words chip from it. Render `WritingCoachArticle` under `IdeaMapCard`.
  - Under any assistant message with `suggestions`, show a chip per suggestion: the text plus `Add to article`, or `✓ Added` via `isSuggestionAdded`.
  - Collect `suggestion` events while streaming and attach them to the new assistant message.
  - The completed banner uses `articleWords`.
- Kit: props `article` and `articleWords`. Peek renders `articleParagraphs`.
- Runner: pass the article props.
- [ ] Step 1: Implement; `npx tsc --noEmit && npx eslint src && npm test` → pass.

### Task 5: Verify on real data
- [ ] Replay the ending turns of the real session with the new loop (scratchpad script, Kimi). Expected: two suggestions, adding both gives an article of 69 words, and the coach quotes only the code number.
- [ ] After the user OKs the migration: a dev-server session in the worktree going through suggest → add → edit → delete → reload; the answer-box peek count equals the card count.
