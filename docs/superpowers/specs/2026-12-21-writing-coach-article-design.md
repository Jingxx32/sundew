# Writing Coach — Learner-Confirmed Article (Tâche 1) — Design

**Status:** Proposal, 2026-12-21.
**Replaces:** the `part.draft` / `lock_sentence` storage of `2026-12-15-writing-coach-agent-design.md` §6.

## 1. Why

Two bugs seen on real data (the one long coach session in the DB, 2026-12-18), both reproduced by replaying its turns against `MODELS.tutor`:

1. **A sentence went missing.** The `ending` part got two accepted sentences on two turns. `lock_sentence` sets
   `part.draft = french`, so the second lock overwrote the first. The saved article was 58 words, but the learner had
   built 69. `update_idea_map` can also rewrite or drop a part that holds a draft.
2. **The word count was wrong.** The UI number (`countWords` over the drafts) was right for the text that was stored, but
   that text was missing a sentence. The coach's own prose made up counts: it said "已达到 80–110 词" at 58 words, and it
   said "约55词" right after a tool returned 58.

The root cause: the article has no home of its own. It is scattered across per-part strings inside the AI-writable
IdeaMap, and the AI writes it silently. The learner never sees the whole text until "Peek" in the answer box.

## 2. Goals, non-goals, anti-goals

**Goals**
- The article is a first-class, ordered list the learner can see during coaching, with a live word count from `countWords`.
- Nothing enters the article unless the learner confirms it. Nothing leaves it unless the learner removes it.
- Every word count the learner sees, in the UI or in the coach's reply, comes from code.

**Non-goals**
- Tâche 2/3, mock exams, auto-filling `WritingForm`. The learner still retypes the article in the answer box.

**Anti-goals**
- The AI can change the article in any way.
- The coach states a word count that isn't the code's number.

## 3. Approaches considered

- **A. AI keeps writing, into a separate append-only list** (`add_sentence` / `revise_sentence`). This is the smallest
  change, but a missed or wrong add is still silent and found late.
- **B. The learner confirms each entry (chosen).** The AI can only *suggest* text. The learner taps to add it, and can edit or
  delete any entry. The AI reads the article but never writes it. Chosen because both bugs come from the AI silently writing
  the learner's text, and B closes that door structurally. It also fits "the learner writes it" better.
- **C. The learner keeps a free-text draft box during coaching.** This is the simplest data model, but the box drifts from
  the sentence-by-sentence coaching, and the AI would have to diff free text to know what's done. Dropped.

## 4. Design

### Data
- `tcf_writing_coach_sessions.article jsonb not null default '[]'`: `Array<{ id: string; partId: string | null; text: string; suggestionId: string | null }>`,
  in insertion order. Limits: at most 30 entries, `text` trimmed 1–600 characters.
- `tcf_writing_coach_messages.suggestions jsonb` (nullable) on assistant messages: `Array<{ id: string; partId: string; french: string }>`.
  These survive a reload so the "Add" button is still there.
- `part.draft` is removed from the IdeaMap schema and from the `update_idea_map` tool. The migration backfills `article`
  from existing non-empty `draft`s (one entry per part, in part order, `suggestionId: null`) and strips `draft` from
  `idea_map`. There are two sessions in prod today.

### Agent tools
- `suggest_sentence({ partId, french })` replaces `lock_sentence`. It keeps the current guard: the learner must have
  attempted the part. It records a suggestion for this turn's assistant message and emits a `suggestion` NDJSON event. It
  does not touch the article. `french` is the learner's attempt with the coach's fix applied, and can be 1–3 sentences.
- `update_idea_map` still manages the plan (parts, ideas, phrases, status, focus) but has no access to the article.
  Normalise `focusPartId: ""` to `null`.
- `finish_coaching` checks the **article**: every part has at least one entry. If not, it returns the parts that are
  missing so the coach can say so. Otherwise it reports `articleWords` against [60, 120].
- Each tool result that mentions length returns `articleWords` and `wordsToTarget` (to 80), both computed by `countWords`.

### Prompt / context
- The snapshot shows the article as a numbered list with part ids and "N words (counted by code)". The IdeaMap JSON no
  longer contains drafts.
- New strict rule: never estimate or state a word count except the code's number from the snapshot or a tool result in this turn.
- The `lock_sentence` instructions are rewritten for `suggest_sentence`: "suggest the accepted text; the learner decides
  whether to add it". The stale-focus reminder now says to call `suggest_sentence`.

### UI (coach mode)
- **My article card**, placed above the chat. It replaces the green draft boxes in the IdeaMap card:
  ```
  我的文章 · 69 words  (target 80–110 · official 60–120)
  ┌ Opening ─ Salut Léa ! J'ai passé le week-end …        [↑][↓][edit][×]
  ├ Main ──── Samedi, on est allés à la pêche. …         [↑][↓][edit][×]
  └ Ending ── Dimanche, il a plu toute la journée.       [↑][↓][edit][×]
  [+ add my own sentence]
  ```
  Entries are grouped into paragraphs by consecutive `partId`. Count colour: below 60 warning, 80–110 success.
- **Suggestion chip** under the assistant message that carried it: the exact text plus `[Add to article]`. After adding, the
  chip shows `✓ Added`. "Added" is derived from an article entry whose `suggestionId` matches, so deleting the entry brings
  the button back.
- Editing is inline (textarea, Save/Cancel). Delete takes one tap, with no confirmation because it's easy to re-add.
- Order: an added entry goes after the last entry of its part, or before the first entry of a later part (IdeaMap
  order). Each entry has ↑/↓ buttons. Added after the browser check, where a forgotten sentence belonged
  *before* the part's closing request.
- The kit "Peek" and the completed banner read the article, so their counts are the same number.

### Server actions (no AI, no budget)
`addCoachArticleEntry(sessionId, { suggestionId } | { text, partId })`, `editCoachArticleEntry(sessionId, id, text)`,
`moveCoachArticleEntry(sessionId, id, -1 | 1)`, `removeCoachArticleEntry(sessionId, id)`. Each one runs `requireFeature("tcf")`, `requireTcfPractice`, the owner check and
the scope check. They are allowed while the session is `active` or `completed`. Each returns the new article and `articleWords`.

### Word count
There is one function, `articleWords(article) = countWords(entries.map(e => e.text).join(" "))`, and it replaces
`totalDraftWords` everywhere: route, actions, DTO, panel, kit and tool results. `countWords` stays as it is. It already
matches `WritingForm`: words are split on spaces, `d'argent` and `pouvez-vous` count as 1 word each, and a lone `! ? : «` is ignored.

## 5. Builder's calls (not decided with the user)
- `jsonb` columns, not a new table: the article is small, always read with its session, and saved in one update.
- The learner can add their own sentence. Otherwise a suggestion the coach forgot to make would leave them stuck.
- No confirmation on delete.
- `suggest_sentence` takes optional `partDone` / `nextFocusPartId`, so progress moves on without the model resending the whole IdeaMap. This changes the plan only, never the article.
- The prompt makes the call mandatory whenever the reply calls a sentence correct or tells the learner to add it. Without that rule, a replay of the browser turn called the tool in 1 of 3 runs; with it, in 4 of 4.
- Tests: pure functions only (`articleWords`, applying add/edit/remove with limits, the backfill mapping). No UI tests.

## 6. Verification
`npx tsc --noEmit && npx eslint src && npm test`. Then replay the real session's ending turns with the new tools. The
article must keep both ending sentences, at 69 words, and the coach must quote 69. Finally, run one short live coach
session on the dev server: suggest, add, edit, delete, reload, and check that the answer-box "Peek" count is the same.
