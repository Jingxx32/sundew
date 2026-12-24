# Vocabulary connector Implementation Plan

> **For agentic workers:** implement task by task with superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Claude can fetch the user's deck words, teach them in a chat, and save each result to the progress Sundew already shows.

**Architecture:** The deck queries and the grading move from the server actions into a server-only module that takes a `userId`. A stateless MCP route (`/api/mcp`) identifies the caller by one private key and exposes three tools over that module.

**Tech Stack:** Next.js route handler, `@modelcontextprotocol/sdk` 1.x (Streamable HTTP, JSON responses), Drizzle, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-24-vocabulary-connector-design.md`

## Global Constraints

- No migration, no AI call, no page change.
- Never export a function that takes a `userId` from a `"use server"` file.
- The site keeps its behaviour: grading there still counts whether or not the word is due.
- zod stays at 3.25, so `mcp-handler` 2.x (zod 4) is out.
- `DATABASE_URL` is production. The only write in this plan is one test word, removed afterwards.
- No UI tests. Commit only when the user asks, without Claude trailers.
- Checks: `npm run typecheck`, `npx eslint . --ignore-pattern 'scripts/.tcf-cache/**'`, `npm test`, `npm run build`.

## Review Focus

1. **Claude repeats a call** for the same word: the second one changes nothing. Real run, Task 3.
2. **Two calls at once** for one new word: only one counts, so the check is in the write itself, not in a read before it. Real run, Task 3.
3. **An id that is not in the decks** (invented, or not a uuid): a readable tool error, no database error text. Real run, Task 3.
4. **Nothing due and no level given:** an empty list with a hint, not an error. Real run, Task 3.
5. **Key not configured:** every request gets 401, `Authorization: Bearer ` with an empty key included. Test in Task 2.

---

### Task 1: Shared deck module

**Files:**
- Create: `src/lib/vocabulary/deck-service.ts`
- Modify: `src/lib/actions/vocab-decks.ts`, `src/app/(main)/vocabulary/_components/deck-overview-grid.tsx` (type import)

**Produces:**

```ts
export type DeckLevelSummary, DeckOverview            // moved from the actions file
export function loadDeckOverview(userId: string): Promise<DeckOverview>
export function loadStudyCards(userId: string, params: {
  level?: CefrLevel; mode: "learn" | "review"; packNumber?: number; limit?: number;
}): Promise<DeckStudyCard[]>
export function rateDeckWord(userId: string, input: { deckEntryId: string; rating: DeckCardRating },
  options?: { onlyIfDue?: boolean }): Promise<{ recorded: boolean; status: VocabDeckStatus; box: number; dueAt: Date | null } | null>
```

- [x] Move the bodies of `getDeckOverview`, `getDeckStudySession` and `gradeDeckCard`. The actions keep their names, inputs and results: `requireUser()`, then the module, then `revalidateDeckPaths()` after a write.
- [x] `rateDeckWord` returns null when the word is not in the decks. With `onlyIfDue`, the upsert carries the condition "learning and due" (`setWhere`); when no row comes back, return the current state with `recorded: false`. `known` ignores the condition.
- [x] Compare the overview and a study batch before and after the move on real data (read-only).

### Task 2: Connector

**Files:**
- Create: `src/lib/auth/bearer.ts`, `src/lib/vocabulary/connector/auth.ts`, `src/lib/vocabulary/connector/server.ts`, `src/app/api/mcp/route.ts`
- Test: `src/lib/vocabulary/connector/auth.test.ts`; extend `src/lib/auth/public-paths.test.ts`
- Modify: `src/app/api/cron/cleanup-guests/route.ts` (use the shared bearer check), `src/lib/auth/public-paths.ts`, `package.json`

**Produces:**

```ts
export function hasBearerSecret(request: Request, secret: string): boolean            // auth/bearer.ts
export async function resolveConnectorUser(request: Request): Promise<string | null>  // connector/auth.ts
export function createVocabularyServer(userId: string): McpServer                     // connector/server.ts
```

- [x] Failing tests first. `resolveConnectorUser`: the right key gives the user id; a wrong key, no header, an unset key with `Bearer `, and an unset user id give null. `/api/mcp` is public, `/api/mcpx` is not.
- [x] Tools `get_words`, `record_word` and `get_progress` as in the spec's table, plus `only: "new" | "due"` on `get_words`, because the site offers the same choice. New words need a level; without one, say so.
- [x] Route: POST only (Next answers 405 to the rest, which the MCP spec allows), 401 without a user, a new server and transport per request.

### Task 3: Real run and docs

- [x] Start the dev server and connect with the SDK's own client: wrong key, right key, tool list, each Review Focus case, then remove the test word.
- [x] Check the change on the site's own progress.
- [x] `CLAUDE.md` (route handlers, env vars), `.env.example`, and `docs/operations/vocabulary-connector.md` with setup, key replacement and limits.
