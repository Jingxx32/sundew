# Speaking Practice Through the Connector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In a Claude chat the user practises TCF speaking Tâche 2 or 3 with an examiner who interrupts, and the result is saved to Sundew.

**Architecture:** Two tools join the existing MCP server at `/api/mcp`. They call a server-only module that takes a `userId`, as the deck tools do. A practice is one `speaking_sessions` row with a new mode, `chat_practice`, so the bank's "Practiced" mark and the Today heatmap count it already; one new page shows it.

**Tech Stack:** Next.js App Router, `@modelcontextprotocol/sdk` 1.x, Drizzle on Postgres, zod 3.25, `node:test` through `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-speaking-connector-practice-design.md`

## Global Constraints

- No AI or speech API call. No change to `VOCAB_CONNECTOR_KEY` / `VOCAB_CONNECTOR_USER_ID`.
- `DATABASE_URL` is production. Two steps write to it, and each waits for the user's OK: applying the migration (Task 2) and the one test practice with its deletion (Tasks 2 and 3).
- Never export a function that takes a `userId` from a `"use server"` file.
- Never offer a reworded copy: only rows with `duplicate_of_id` null.
- Goal codes, verbatim. Tâche 2: `five_questions`, `follow_ups`, `open_close`. Tâche 3: `position`, `two_arguments`, `objection`, `closing`.
- At most 3 corrections; `said`, `better`, `why` and `nextFocus` at most 200 characters each.
- Exam text never goes into tracked files. Examples in code and tests are invented.
- Semantic colour tokens and the existing `HomeCard` / `Button` parts only. No UI or navigation tests.
- Commit only when the user asks, with plain conventional messages and no Claude trailers.
- The worktree already holds 12 uncommitted files of bank changes, two of which this plan edits too (`tcf-speaking.ts`, `schema.ts`). Keep the two pieces of work separable (Task 1, step 1).

## Review Focus

1. **Claude saves the same practice twice** (a retry, or a correction): one row, holding the latest content. Real run, Task 2.
2. **An id Claude made up, or the id of another session:** a readable refusal, no database text, and the other row unchanged. Real run, Task 2.
3. **"Another one" when a topic has a single prompt, or every prompt is practised:** still a prompt, never an empty answer. Test in Task 1.
4. **A topic typed without accents, in English, or that matches nothing:** a match in the first two cases, the category list in the third. Test in Task 1, real run in Task 2.
5. **Goal codes of the other Tâche, or repeated codes:** refused and named; repeats count once. Test in Task 1.

## Files

| File | Responsibility |
|---|---|
| Create `src/lib/tcf-speaking/practice.ts` | Pure: goals, report type, goal check, topic match, prompt choice |
| Create `src/lib/tcf-speaking/practice.test.ts` | Tests for the file above |
| Create `src/lib/tcf-speaking/bank-prompt.ts` | The `speaking_prompts` upsert, shared by the bank and the connector |
| Create `src/lib/tcf-speaking/practice-service.ts` | Server-only reads and writes for one user |
| Create `src/lib/tcf-speaking/connector.ts` | The two tools and their descriptions |
| Create `src/lib/connector/results.ts` | `json`, `failed`, `guarded`, moved out of the vocabulary server |
| Create `src/app/(main)/speaking/practice/[sessionId]/page.tsx` | The record page |
| Modify `src/lib/db/schema.ts`, new `drizzle/0063_*.sql` | The new mode; `report` gets its type |
| Modify `src/lib/vocabulary/connector/server.ts`, `src/app/api/mcp/route.ts` | Register the tools; server renamed |
| Modify `src/lib/actions/tcf-speaking.ts`, `src/lib/actions/today.ts` | Use the shared upsert; read practices |
| Modify `speaking-recent-card.tsx`, `today/_components/skill-cards.tsx` | Labels and link |
| Modify `CLAUDE.md`, `docs/README.md`, `docs/operations/vocabulary-connector.md`, `.env.example` | Say that the connector covers speaking |

---

### Task 1: Goals, prompt choice and storage type

**Files:** create `practice.ts`, `practice.test.ts`; modify `src/lib/db/schema.ts:1426,1509`; generate the migration.

**Interfaces, produces:**

```ts
export const PRACTICE_GOALS: Record<SpeakingBankTache, readonly { code: PracticeGoalCode; label: string }[]>;
export type PracticeGoalCode =
  | "five_questions" | "follow_ups" | "open_close"
  | "position" | "two_arguments" | "objection" | "closing";
export const PRACTICE_GOAL_CODES: readonly [PracticeGoalCode, ...PracticeGoalCode[]]; // for z.enum
export type PracticeCorrection = { said: string; better: string; why: string };
export type ChatPracticeReport = {
  version: 1; tache: SpeakingBankTache; met: PracticeGoalCode[]; corrections: PracticeCorrection[]; nextFocus: string;
};
export function checkGoals(tache: SpeakingBankTache, met: readonly PracticeGoalCode[]):
  | { ok: true; met: PracticeGoalCode[]; missing: PracticeGoalCode[] }  // both in display order, no repeats
  | { ok: false; wrong: PracticeGoalCode[] };
export function matchesTopic(topic: string, fields: readonly (string | null | undefined)[]): boolean;
export function choosePrompt<T extends { practised: number }>(prompts: readonly T[], random?: () => number): T | null;
```

Labels, in display order. Tâche 2: "Five questions", "Two follow-ups", "Opening and closing". Tâche 3: "Clear position", "Two arguments with examples", "An objection answered", "Closing sentence".

- [x] **Step 1: Keep the bank changes separable.** If they are still uncommitted, save them: `git diff` into `scripts/.tcf-cache/speaking-repair/bank-page-changes.patch` (gitignored). Then `git fetch origin` and check that `origin/main` has no migration `0063`.
- [x] **Step 2: Write the failing tests**

```ts
test("goals are checked against their Tâche", () => {
  assert.deepEqual(checkGoals(3, ["closing", "position", "position"]), {
    ok: true, met: ["position", "closing"], missing: ["two_arguments", "objection"],
  });
  assert.deepEqual(checkGoals(2, ["five_questions", "objection"]), { ok: false, wrong: ["objection"] });
});

test("a topic matches without accents, in either language", () => {
  const fields = ["Le vélo est-il utile à l’école ?", "Is cycling useful at school?", null, "Education & learning"];
  for (const topic of ["velo", "École, vélo", "cycling school", "education", "  "]) assert.ok(matchesTopic(topic, fields), topic);
  assert.ok(!matchesTopic("vélo montagne", fields));
});

test("the least practised prompt comes first, and there is always one", () => {
  const prompts = [{ id: "a", practised: 2 }, { id: "b", practised: 1 }, { id: "c", practised: 1 }];
  assert.equal(choosePrompt(prompts, () => 0)?.id, "b");
  assert.equal(choosePrompt(prompts, () => 0.99)?.id, "c");
  assert.equal(choosePrompt([prompts[0]])?.id, "a");
  assert.equal(choosePrompt([]), null);
});
```

- [x] **Step 3: Run them:** `npx tsx --test src/lib/tcf-speaking/practice.test.ts`. Expected: FAIL, module not found.
- [x] **Step 4: Implement `practice.ts`.** `matchesTopic` lowercases, strips accents, splits the topic on anything that is not a letter or digit, ignores words of one or two letters, and needs every remaining word somewhere in the joined fields. A blank topic matches everything. `choosePrompt` keeps the prompts with the lowest `practised` and picks one with `random`.
- [x] **Step 5: Run the tests again.** Expected: 3 pass.
- [x] **Step 6: Schema.** Add `"chat_practice"` to `speakingModeEnum`; type `speakingSessions.report` as `$type<ChatPracticeReport>()` with a type-only import, and correct its comment (only `chat_practice` rows fill it). Add `"chat_practice"` to the mode union in `today.ts:82` and in `SpeakingRecentItem`.
- [x] **Step 7: Generate the migration:** `npm run db:generate`. Expected: one new file whose only statement is `ALTER TYPE "public"."speaking_mode" ADD VALUE 'chat_practice';`. Do not apply it yet.
- [x] **Step 8:** `npm run typecheck` passes.

### Task 2: Practice service and the two tools

**Files:** create `bank-prompt.ts`, `practice-service.ts`, `connector.ts`, `src/lib/connector/results.ts`; modify `src/lib/vocabulary/connector/server.ts`, `src/app/api/mcp/route.ts`, `src/lib/actions/tcf-speaking.ts:178`.

**Interfaces, consumes:** everything Task 1 produces.

**Interfaces, produces:**

```ts
// bank-prompt.ts (server-only)
export type BankPromptSource = { id: string; tache: number; promptFr: string; duplicateOfId: string | null; scenarioTitle: string | null };
export function upsertBankPrompt(executor: Pick<typeof db, "insert">, task: BankPromptSource): Promise<string>; // speaking_prompts.id

// practice-service.ts (server-only)
export type PracticeTask = {
  id: string; tache: SpeakingBankTache; promptFr: string; translationEn: string | null; category: string | null; scenario: string | null;
};
export function loadPracticeTask(userId: string, request: { tache: SpeakingBankTache; topic?: string; repeat?: boolean; skip?: string }): Promise<
  | { found: true; practiceId: string; task: PracticeTask; practised: number; lastFocus: string[] }
  | { found: false; categories: { category: string; prompts: number }[] }>;
export function savePractice(userId: string, input: {
  practiceId: string; taskId: string; met: PracticeGoalCode[]; corrections: PracticeCorrection[]; nextFocus: string;
}): Promise<
  | { saved: true; tache: SpeakingBankTache; met: PracticeGoalCode[]; missing: PracticeGoalCode[] }
  | { saved: false; reason: "unknown_task" | "wrong_goals" | "id_taken"; wrong?: PracticeGoalCode[] }>;

// connector.ts
export function registerSpeakingTools(server: McpServer, userId: string): void;

// vocabulary/connector/server.ts: createVocabularyServer is renamed
export function createSundewServer(userId: string): McpServer; // server name "sundew"
```

- [x] **Step 1: Move without changing behaviour.** `json`, `failed`, `guarded` go to `results.ts` (log tag `[connector]`). The insert in `openSpeakingBankPrompt` becomes `upsertBankPrompt`, which links the primary (`duplicateOfId ?? id`); the action keeps its checks and calls it. `npm run typecheck` and `npm test` pass.
- [x] **Step 2: `loadPracticeTask`.**
  - Candidates: primaries of the Tâche. `practised` is the user's completed sessions of any mode on that primary, as the bank counts them.
  - `topic` is matched against the French prompt, the translation, the scenario title and the category label.
  - `repeat` keeps only prompts with a `chat_practice` row and takes the one whose latest practice is oldest. Otherwise `choosePrompt`.
  - `practiceId` is a fresh `crypto.randomUUID()`; nothing is stored.
  - `lastFocus` is `nextFocus` of the user's last three `chat_practice` rows of this Tâche, newest first.
  - Nothing left after filtering: `found: false` with every category of the Tâche and its number of prompts.
- [x] **Step 3: `savePractice`.** Load the task (Tâche 2 or 3), then `checkGoals`. In one transaction: `upsertBankPrompt`, then insert the session with `id = practiceId`, mode `chat_practice`, status `completed`, `startedAt = completedAt = now`, scores null and the report. On conflict on `id`, update `promptId`, `report` and `completedAt` only where `user_id` is this user and mode is `chat_practice`. No row back means `id_taken`.
- [x] **Step 4: Register the tools** with these inputs, and call `registerSpeakingTools` from `createSundewServer`.

  `get_speaking_task`, title "Get a speaking prompt", read-only: `tache` (2 or 3), `topic` (optional, 1 to 80 characters), `repeat` (optional boolean), `skip` (optional uuid: the prompt just shown, when the user asks for another one).

  `record_speaking_practice`, title "Save speaking practice", `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: true`: `practiceId` and `taskId` (uuid), `met` (array of `PRACTICE_GOAL_CODES`, at most 7), `corrections` (at most 3), `nextFocus`; text limits as in Global Constraints. The answer holds the labels of the goals met and missing, and `link`: `<BETTER_AUTH_URL origin>/speaking/practice/<practiceId>`.

  Refusals, in words Claude can act on:
  - `unknown_task`: "No speaking prompt has this id. Use the task id from get_speaking_task."
  - `wrong_goals`: "These goals belong to the other Tâche: <codes>. Send only goals of Tâche <n>."
  - `id_taken`: "This practiceId cannot be used. Call get_speaking_task again and save with its new practiceId."

- [x] **Step 5: Descriptions.** They are what makes Claude an examiner, so use this text. `get_speaking_task`:

```text
Returns one TCF Canada speaking prompt from the user's Sundew bank to practise with you as the examiner. There is no time limit. If the user did not say which Tâche, ask: 2 (they question you to get information) or 3 (they defend an opinion).

Show the French prompt; give the translation only if asked. If lastFocus is not empty, remind the user of its first line. Let them prepare as long as they like, and ask them to answer in short parts, one idea per message. Then stay in role, in French, until the goals are met or they stop.

Tâche 2: you are the "je" of the prompt. The user opens and leads. Answer only what was asked, in one or two sentences, with invented but consistent details, and never offer everything at once. Once per practice, give a vague answer or ask something back, so they have to react. Use tu or vous as the situation requires. Goals: at least five questions on different points; at least two follow-ups that build on an answer; a proper opening and closing.

Tâche 3: you are an examiner who does not simply listen. Interrupt at least twice, the first time before the first argument is complete: ask what a word means, contradict, or, when an answer sounds learned by heart, ask something they cannot have prepared. Never announce it, and use at most two sentences. Goals: a clear position; two arguments, each with a concrete example; one objection answered by granting part of it and then defending the position; a closing sentence.

Do not interrupt if the user asks you not to. Count the goals silently. Do not correct during the role-play; if a sentence cannot be understood, say so in role. If they are stuck, help one step at a time: an easier question, then three to five key words, then one sentence frame with a gap. Never give a finished answer, not even at the end: improve their own sentences instead.

Afterwards leave the role and write in the user's language, with French examples: which goals were met; at most three corrections, those that block understanding first; then have them say the weakest part again. Give no score or level, and do not judge pronunciation or fluency, because you only see text. Finish with record_speaking_practice.
```

  `record_speaking_practice`:

```text
Saves one finished speaking practice to Sundew. Call it once, after the user has said the weakest part again, or when they stop early. Do not call it if they never answered. Saving again with the same practiceId replaces the first save. Report what they showed, not what they meant to do. Write why and nextFocus in English; keep said and better in French.
```

  Add to the server instructions, after the first paragraph: "It also has TCF Canada speaking prompts. When the user wants to practise speaking, call get_speaking_task and follow its description." Change the first sentence to call Sundew the user's French trainer, for vocabulary and TCF speaking.

- [x] **Step 6:** `npm run typecheck`, `npx eslint src`, `npm test` pass.
- [x] **Step 7: Gate. Ask the user before applying the migration to production.** Say that it adds one allowed value, changes no row, and that Postgres cannot easily remove the value again. After the yes: `npm run db:init`, then `npm run sample:check`.
- [x] **Step 8: Real run, with the user's OK for one test practice.** Start this worktree's dev server. A throwaway `connector-check.tmp.mjs` (gitignored by `*.tmp.mjs`) uses the SDK's own client with the key from `.env` and never prints the key. Show the user the counts:

| Call | Expected |
|---|---|
| No key | 401 |
| List tools | 6 tools |
| `get_words` | Same shape as before the move |
| Prompt for Tâche 2, then 3, 20 times each | Right Tâche every time, no reworded copy |
| Topic without accents; topic in English | A matching prompt |
| Topic "xyzxyz" | Categories: 9 for Tâche 2, 8 for Tâche 3 |
| `repeat` before any practice | Categories, no error |
| Save, then save again with another `nextFocus` | One row, second text |
| Save with a Tâche 2 goal on a Tâche 3 prompt | Refused, code named |
| Save with the id of the existing read-aloud session | Refused, that row unchanged |
| Save with an invented `taskId`; a 201-character `why` | Refused in plain words, no SQL |
| Next prompt for the same Tâche | `lastFocus` starts with the saved line |

Keep the test row for Task 3 and note its id.

### Task 3: Record page and labels

**Files:** create the record page; modify `src/lib/actions/tcf-speaking.ts` (`getSpeakingHome`, new read), `speaking-recent-card.tsx`, `skill-cards.tsx:71`.

**Interfaces, consumes:** `PRACTICE_GOALS`, `ChatPracticeReport`, the test row.

**Interfaces, produces:**

```ts
export async function getChatPractice(sessionId: string): Promise<{
  tache: SpeakingBankTache; practisedAt: Date; promptFr: string | null; translationEn: string | null; report: ChatPracticeReport;
} | null>;                                                      // requireFeature("speaking"), own rows only
// SpeakingRecentItem gains: goals: { met: number; total: number } | null  (null unless chat_practice)
```

- [x] **Step 1: `getChatPractice`.** Null for a value that is not a uuid, for another user's row, and for any other mode.
- [x] **Step 2: The page**, gated with `pageGate("speaking")`; null means `notFound()`. Content and order as in the spec's sketch: back link to Speaking; "Practice with Claude · Tâche 3 · December 24"; the prompt in French with `lang="fr"` and `frenchSpacing`, then the translation; Goals, each from `PRACTICE_GOALS` with a check or a dash and text for screen readers; Corrections (You said / Better / Why), left out when there are none; Next time. If the prompt row is gone, leave the prompt out.
- [x] **Step 3: Labels.** Recent practice: kind "With Claude", status "3 of 4 goals", link to `/speaking/practice/<id>`. Today's Speaking card: "Practice with Claude".
- [x] **Step 4:** `npm run typecheck`, `npx eslint src`, `npm test` pass; `guard-coverage.test.ts` covers the new action as it is.
- [x] **Step 5: Look at it in the browser**, desktop and 375 px, light and dark: the record page, Recent practice, the bank card of that prompt ("Practiced 1×"), Today. `/speaking/practice/<random uuid>` gives the 404 page. No console errors. Send the user a screenshot.
- [x] **Step 6: Delete the test practice**, that one `speaking_sessions` row by id, under the OK given in Task 2. Check that the user's session count is back to what it was. The `speaking_prompts` row stays, as it does after opening any prompt.

### Task 4: Docs and release

- [x] **Step 1: Docs.** Operations page: the two tools, how a practice goes, the voice fallback (prompt in text, role-play by voice, save in text), what a leaked key now allows. `CLAUDE.md`: the connector covers speaking; `practice-service.ts` is its module; `speaking_sessions` has the mode `chat_practice`. `docs/README.md` and `.env.example`: one line each.
- [x] **Step 2: Final checks:** `npm run typecheck`, `npx eslint . --ignore-pattern 'scripts/.tcf-cache/**'`, `npm test`, `npm run build`. Read the whole diff: no exam text, no key, no personal data.
- [ ] **Step 3: Gate. Ask the user** before each commit, push and pull request. The bank changes ship first, as their own pull request; after they are live, `sets-original.mjs --apply` runs (approved separately). This work follows as a second one.
- [ ] **Step 4: After the deploy, with the user.** In Claude, check that both speaking tools are listed (reconnect the connector if not) and set them to "Always allow". The user does one typed Tâche 3 and one Tâche 2 by voice on the phone. Write what happened in the operations page: whether voice mode can call the connector, and whether the interruptions felt right.
