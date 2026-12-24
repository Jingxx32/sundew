# Vocabulary connector: learn deck words by talking to Claude

Short design (small change), approved 2026-12-24.

> Saving and grading changed the same day: `record_words` saves a whole batch, and words are
> scheduled with FSRS. See [the FSRS design](2026-12-24-deck-fsrs-design.md).

## Why

Flashcards on the site are hard to stick with. Talking with an assistant about the words is
easier, but the assistant must know which words are due, and the result must land on Sundew.

## Goals / non-goals

- Goal: in any Claude chat, "teach me 10 B1 words" pulls words from the user's own decks, and
  each result updates the same progress the site shows.
- Goal: opening it to other people later changes only how a caller is identified.
- Non-goal now: other users, ChatGPT, Gemini, a directory listing.
- Non-goal now: looked-up words (`user_vocabulary`, gaps). They keep a separate schedule.
- Non-goal now: a chat inside Sundew, a new progress page, or counting deck words in the Today
  heatmap (it does not count them today, whichever way they are studied).

## Approaches considered

1. **Remote MCP server on Sundew, one private key (picked for now).** Works in Claude with a
   fixed key. No migration, no sign-in pages. One user only; ChatGPT cannot send a fixed key.
2. The same server with OAuth sign-in. Needed for other people and for ChatGPT. Adds an
   authorization server, a consent page and tables. This is the later step, once the user has
   found that learning this way works.
3. Copy a word list into Claude and paste results back. No build, but progress is manual work.

## Design

**Route** `src/app/api/mcp/route.ts`, Streamable HTTP, stateless, using
`@modelcontextprotocol/sdk` 1.x (it accepts the repo's zod 3.25; `mcp-handler` 2.x pulls in
zod 4). `/api/mcp` joins `PUBLIC_PREFIXES`, because Claude's servers have no session cookie; the
route checks the key itself, the way `/api/cron` does.

**Caller.** `Authorization: Bearer <key>`, compared in constant time with
`VOCAB_CONNECTOR_KEY`; a match acts as `VOCAB_CONNECTOR_USER_ID`. If either is unset the route
answers 401. One function, `resolveConnectorUser(request)`, returns the user id; OAuth later
replaces its body and nothing else in the route.

**Shared code.** The queries and the grading in `src/lib/actions/vocab-decks.ts` move to a
server-only module that takes a `userId`. The existing actions call `requireUser()` and then that
module, so the site and Claude use one scheduler.

**Tools**

| Tool | Input | Result |
|------|-------|--------|
| `get_words` | `level?`, `count` (default 10, max 20), `only?` (`new` or `due`) | Words with id, part of speech, gender, IPA, meanings, examples, collocations, status. With a level: due words first, then new ones by frequency. Without: due words from every level. |
| `record_word` | `id`, `rating` | The new status and next review date |
| `get_progress` | none | Known / learning / mastered / due / new per level |

`only` was added while building: the site offers "new" and "review" separately, and without it a
long due list would hide the new words. New words need a level.

`get_words` and `get_progress` are marked read-only. `record_word` is marked as changing data, so
Claude may ask before using it; the user can choose "Always allow".

**Grading.** Claude records each word as soon as it is finished, so stopping midway loses nothing.

- `good`: used or recalled correctly without help
- `hard`: right only after a hint
- `again`: not recalled
- `known`: the user says they already know it; it leaves the queue

A rating counts only when the word is new or due; otherwise the tool changes nothing and returns
the current state. A repeated call therefore cannot push a word ahead. `known` always counts.

**Teaching style** lives in the server's instructions: one word at a time, make the user produce
the word in a sentence, correct briefly, reuse earlier words. Claude's docs do not say whether it
reads them, so what each rating means (what the user did, not what they claim) is in
`record_word`'s own description.

**Progress on the site.** `/vocabulary`, the deck pages and `/review` already read this progress.
No page changes.

## Cost and limits

- Sundew makes no AI calls. The conversation uses the user's Claude plan.
- A leaked key lets someone read the deck and change this user's word progress, nothing else.
  Replace the key in Vercel and re-add the connector.
- Voice: Claude's help pages say voice mode can use connected tools and speaks French (beta), but
  do not say whether custom connectors are included. Check on a phone after release.

## Later: other people and other assistants

Swap the key for OAuth through Better Auth, with a consent page; guests stay excluded. ChatGPT's
docs accept OAuth or no sign-in, not a fixed key. Gemini's web app takes an MCP URL and registers
itself or asks for client credentials. The three tools stay as they are.

## Verification

- Local: call the route with a wrong key (401) and the right key; list the tools; fetch words.
- Real run: grade one new word, repeat the call (no change), check it on `/vocabulary`, then reset
  that word. The database is production, so only that one row is touched.
- After deploy: add the connector in Claude and finish a short session.
