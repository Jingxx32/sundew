# AI tutor as an agent — design proposal

**Status:** proposal, not scheduled. Nothing here is approved for implementation.
**Date:** 2026-12-13. Revised the same day after discussion; §0 overrides the phase order below.
**Builds on:** the current TCF tutor (`src/app/api/tcf/tutor/route.ts`, `src/lib/tcf/tutor/context.ts`),
the revised error taxonomy (`docs/superpowers/specs/2026-12-13-error-taxonomy-revision-design.md`),
and what we took from two agent projects: Pi (earendil-works/pi) and DeepTutor (HKUDS/DeepTutor).

---

## 0. Revised direction (after discussion, 2026-12-13)

Reviewing this proposal changed its order. The tool loop below is still the long-term shape,
but it is no longer the first step.

1. **The tutor speaks first.** The first thing to ship is a repeated-mistake card on the writing
   feedback page: after an essay, it names mistakes the learner has made in earlier essays. Code
   decides; no AI call. Design: `2026-12-13-repeated-mistake-card-design.md`.
2. **The learner profile comes before tools.**
   - What the model cannot know is the learner: their recurring causes and weak question types.
   - It already knows grammar facts well: Kimi-K3.1-Pro made no errors on the 2026-12-04 grammar
     check. So `lookup_dictionary` and `conjugate_verb` add little accuracy.
   - The cross-source profile (§6) is useful without any loop. It can be added as about 5 lines
     to the existing tutor prompt and to writing-task generation.
3. **Use a loop only where the steps cannot be predicted.**
   - A question about one TCF item needs the item and its text. That is a fixed workflow, where
     code fetches the context: no tool decisions, no extra round, no added latency. If a
     definition helps, code can look up the French words in the question before the call.
   - Questions about the learner's own history ("do I keep missing these?", "did I fix my usual
     mistakes in this essay?") are the ones where the model should choose what to fetch. Only
     these get the tool loop, and only last.
4. **Only repeated mistakes, for now.** Progress messages ("you got this right this time") and
   matching across sources (TCF answers, vocabulary, notebook) are out of scope. Only writing
   errors use the 38 taxonomy leaves, so cross-source matching needs a mapping first.

Revised phases:

| Phase | What ships | AI cost |
|---|---|---|
| 1 | Repeated-mistake card on the writing feedback page | none |
| 2 | `loadLearnerSnapshot` (§6), added to the existing tutor prompt and to writing-task generation | a few more prompt lines |
| 3 | Tutor on the writing feedback page: ask about an error card, as a fixed workflow (rule and the learner's past errors fetched by code) | one call per question, as today |
| 4 | Tool loop (§4) for history questions only: `search_my_history` and `get_rule`; the provider check and tutor eval (§7, Phase 0/0b) come first | 1.3–1.8× on the questions that use it |
| 5 | Speaking suggestions with `speaking_assessments` and `speaking_profile` | to be defined |
| later | Progress messages; cross-source matching; smart review | — |

Sections 1–12 below are the original proposal, kept for the loop design they describe.

---

## 1. What changes for the learner

Today the tutor gets a fixed bundle of material for each answer and replies from that and from
memory. As an agent, it looks things up in Sundew's own data first and answers from what it found.
The page stays the same. While the tutor looks something up, a short line appears, such as
"Looking up *fermer*…", and the answer follows.

| The learner asks | Today | As an agent |
|---|---|---|
| "venir 的虚拟式怎么变？" | Recites the forms from model memory, which is sometimes wrong. | Calls `conjugate_verb`, which uses Sundew's own conjugation engine, then explains from the exact table. |
| "fermer les yeux 是什么意思？" | Glosses it from memory. | Calls `lookup_dictionary`, which uses the Wiktionary data Sundew already stores. No extra AI call. |
| "我是不是经常错这种题？" | Sees only the 8 most relevant notebook notes, so it cannot say. | Calls `search_my_history`, then answers with real numbers. For example: "4 of your last 6 inference questions were wrong; 2 notebook notes cover this." |
| On a writing feedback card: "为什么是 qu'il 不是 que il？" | No tutor on this page. | Reads the `elision` rule and the learner's past elision errors, then explains them together. |
| "把这个记下来" | The learner presses "Add to notebook". | The tutor can suggest a card. It is saved only when the learner presses the button. |

A question that needs no lookup is answered in one model call, as it is today.

---

## 2. How the tutor works today

One learner question means one model call. Before the model sees the question, the route has
already gathered everything:

```
POST /api/tcf/tutor
  → load question (+ passage / transcript / explanation / image)
  → load last 12 turns of this question's thread      (THREAD_RESEND_LIMIT)
  → load notebook context: top 8 notes, 300-char excerpts  (loadNotebookContext)
  → buildTutorMessages(...)   → one fixed prompt
  → streamTutorAnswer(...)    → Kimi-K3.1-Pro, thinking "low", max_tokens 1000
  → stream NDJSON deltas, save user + assistant turns
```

This works for questions about the passage. It has three limits:

1. **The model cannot fetch anything.** If it needs a definition, a verb table or the learner's
   history, it guesses or does without, even though Sundew has the data (`findEntries`,
   `conjugate`, attempts, errors, vocabulary gaps).
2. **The context is the same for every question.** The 8 notebook notes are sent with every
   question, whether or not they matter. Anything outside those 8 is invisible.
3. **It only exists on TCF pages.** `AskTarget` is `{ questionId, chosen, revealed, locked }`.
   Writing feedback and speaking have no tutor.

---

## 3. Goals, non-goals, anti-goals

**Goals**
- The tutor fetches what an answer needs, through tools, instead of receiving everything in advance.
- Facts come from Sundew's data: verb forms from the conjugation engine, meanings from the
  dictionary, and the learner's history from the database.
- One agent core serves several surfaces: the TCF question first, then writing feedback, then
  speaking.
- Answers are personal. The tutor sees the learner's weak points across all sources, not just
  their notebook.

**Non-goals (for now)**
- Smart review: abstracting errors into causes and building an exam from "cause + concrete
  errors". It stays an idea, as decided on 2026-12-13. Section 6 only prepares the data for it.
- Background agents that act without a learner question.
- Several agents talking to each other.
- Using the frozen `review_*` / `practice_*` tables.

**Anti-goals** (it would count as a failure even if it works)
- Answers that arrive noticeably later without being noticeably better.
- The tutor writing to the learner's data (notebook, settings) without a click.
- Tutor spend that grows several-fold for questions that need no tool.

---

## 4. The agent loop

```
learner ask
   │
   ▼
snapshot (always sent, small)  ──►  model + tool list
                                          │
                     ┌──── tool calls? ───┤
                     │ yes                │ no
                     ▼                    ▼
           validate args (Zod)      stream final answer ──► save turns
           run tools (parallel,           ▲
           read-only, time-boxed)         │
                     │                    │
                     └─► append results ──┘   (up to N rounds, then forced answer)
```

The design choices and where they come from:

- **A small snapshot plus tools on demand** (from DeepTutor). Every call gets a short snapshot:
  - the question block, as `questionBlock` builds it today;
  - the learner's level;
  - a profile summary of about 5 lines (section 6).

  The notebook, history, dictionary and conjugation are tools. Simple questions get a shorter
  prompt than today.
- **A round budget with a forced finish** (from DeepTutor's exploration, settlement and
  forced-finish phases).
  - The model gets at most **3 tool rounds**.
  - After that, the next call is sent with `tool_choice: "none"` and a system line: "Answer now
    with what you have."
  - Each round has a timeout, so the whole turn ends well inside the route's `maxDuration`
    (60 s today; Vercel Hobby caps it at 300 s).
- **One budget unit per learner question.**
  - `getChatAI("tutor")` charges the daily tutor limit in `guard()` each time it is called (40 per
    day for members).
  - So the loop calls it **once per turn** and reuses the client for every round. One question
    still costs one unit, not three.
- **Short tool results for the model, full results for the page** (from Pi, where a tool result
  has `content` and `details`).
  - `content` is what the model sees: at most about 15 lines, already shortened.
  - `details` is the full result, which goes to the page (for the "Looking up…" line or an
    expandable source) and to logs.
  - The thread saves only the final answer text. Tool results are never resent in later turns.
- **Hooks around every tool call** (from Pi's `beforeToolCall` / `afterToolCall`). Logging,
  timing, shortening results and per-tool limits live in one place instead of in each tool.
- **No half-finished tool calls** (from Pi). If a round stops at `finish_reason: "length"`, the
  tool arguments are incomplete JSON. The loop does not run them; it asks the model for the
  final answer instead.
- **Arguments checked before a tool runs** (from DeepTutor's tool-argument guard).
  - Every tool has a Zod schema.
  - Bad arguments come back as a short error result the model can correct, for example
    "tense must be one of: présent, imparfait, …". They do not crash the turn.
- **Stopping the loop on purpose** (from Pi's `terminate` flag). A tool result can end the loop
  directly. `propose_notebook_card` uses this: once the card is proposed, the turn is over.
- **Events streamed to the page** (from Pi's event stream). The current NDJSON
  `TutorStreamEvent` gets two new events:
  - `tool_start { name, label }`
  - `tool_end { name, ok }`

  Existing events stay unchanged: `delta`, `done`, `error`.

---

## 5. Tools, first set

All tools in the first set are **read-only**. Any write goes through a button the learner presses.

| Tool | Arguments | Returns (`content`) | Built on | AI cost |
|---|---|---|---|---|
| `lookup_dictionary` | `word` | Top 3 senses, part of speech, gender, 1 example each | `findEntries` (`src/lib/dictionary/lookup.ts`) | none |
| `conjugate_verb` | `infinitive`, `tense` | The six forms, plus the auxiliary for compound tenses | `conjugate` (`src/lib/conjugation/source.ts`) | none |
| `search_my_history` | `source` (`tcf` / `writing` / `vocabulary` / `notebook`), `query?`, `page?` | At most 10 lines a page and a "more" marker | `tcf_question_attempts`, `errors`, `vocabulary_gaps`, `tcf_notes` | none |
| `get_rule` | `leaf` (one of the 38 taxonomy keys) | The leaf's label, rule and examples | `rules` table / `SUBCATEGORY_RULES` | none |
| `propose_notebook_card` | `kind`, `focus` | A card proposal the page shows as a button; **terminates the loop** | The existing proposal flow (`ProposalSchema`) | one call, as today |

`search_my_history` is a bounded, paged history tool, modelled on DeepTutor's record tool. The
model gets a page, not a dump. It asks for page 2 only if page 1 was not enough. This keeps the
prompt short when a learner has thousands of attempts.

A tool's description says when to use it, in the same "use when" style as the taxonomy rules,
for example "Use when the learner asks what a word or expression means." Tool descriptions are
prompt text, so they are reviewed like prompt text.

---

## 6. The learner model: one profile from every source

Today `src/lib/learner-profile.ts` builds the error profile from writing errors only, and it is
used for task generation and cloze selection. The agent needs one profile across all sources:

| Source | Table | What it says about the learner |
|---|---|---|
| Writing errors | `errors` (38 leaves) | Which grammar and spelling causes recur |
| TCF answers | `tcf_question_attempts` + skill tags | Which question types and comprehension skills fail |
| Unknown words | `vocabulary_gaps`, `user_vocabulary` | Which words, and which dimension (meaning, gender, spelling) |
| Notebook | `tcf_notes` | What the learner chose to keep |
| Speaking | `speaking_assessments` | Pronunciation and fluency scores |
| Personal profile | `speaking_profile` setting | Who the learner is (job, interests), for examples and topics |

**Design rules**
- **Code decides; the model only reads** (from DeepTutor, where the engine, not the model, decides
  mastery). A function `loadLearnerSnapshot(userId)` computes the top weak points per source with
  plain counts and recency, and returns about 5 lines. The model never stores or changes a mastery
  value.
- **No new tables in the first version.** The snapshot only queries existing tables. If it turns
  out to be slow, it can be cached per user per day.
- **The revised taxonomy is what makes "cause" possible.** With a use-when rule per leaf, writing
  errors are grouped by cause, such as `er_e_ez_confusion` or `elision`, not by surface form.
  This is the data smart review would need later; nothing more is built for it now.

---

## 7. Phases

Each phase ships on its own and can be stopped after.

| Phase | What ships | How we know it works |
|---|---|---|
| **0. Provider check** (½ day) | A throwaway script: 10 asks on Kimi-K3.1-Pro through Nebius with the `tools` parameter. | Tool calls come back well-formed, also while streaming and with thinking on. If not, see section 9. |
| **0b. Tutor eval** | `scripts/eval-tutor.ts`, like the taxonomy eval: about 30 asks, each with the tool it should call (or none) and a check on the answer. Run it on today's tutor for a baseline. | A summary line: right tool · wrong tool · no tool when one was needed · answer check failed. |
| **1. Agent core + 2 tools** | The loop in `src/lib/agent/`, `lookup_dictionary` and `conjugate_verb`, on the TCF tutor. The page shows the "Looking up…" line. | Eval: verb-form and meaning questions call their tool. Answers with no tool are not slower than today. |
| **2. History + snapshot** | `search_my_history` and `loadLearnerSnapshot`. Notebook context moves out of the prompt and into the tool. | Eval history questions get real counts. The prompt for simple questions gets shorter. |
| **3. Notebook proposal as a tool** | `propose_notebook_card` with `terminate`. The button stays the only way to save. | The proposal matches what the button produces today. |
| **4. Writing surface** | Tutor on the feedback page: ask about an error card. Adds `get_rule`. The ask target gets a writing variant. | Asking about any of the 38 leaves gets the rule plus the learner's own past errors. |
| **5. Speaking surface** | Suggestions after a speaking turn, using `speaking_assessments` and `speaking_profile`. | To be defined with the speaking pilot. |
| *Later, not planned* | Smart review: causes → exam paper. | — |

---

## 8. Where the code goes

```
src/lib/agent/
  loop.ts          runAgent({ client, model, messages, tools, budget, signal, onEvent })
                   generic: knows nothing about French or TCF
  tool.ts          defineTool({ name, description, schema, label, run })
                   run() returns { content, details, terminate? }
src/lib/tutor/
  snapshot.ts      loadLearnerSnapshot(userId)
  tools/           dictionary.ts, conjugation.ts, history.ts, rule.ts, notebook-card.ts
  surfaces/        tcf.ts (today's questionBlock), writing.ts, speaking.ts
src/app/api/tcf/tutor/route.ts
                   swaps streamTutorAnswer for runAgent; keeps auth, budget, saving
```

- `AskTarget` (`src/components/companion/state.ts`) becomes a union:
  `{ surface: "tcf", questionId, chosen, revealed, locked } | { surface: "writing", submissionId, errorId? } | …`.
- It stays a **route handler**, not a server action, because it streams. CLAUDE.md lists the
  tutor among the routes that exist for this reason.
- Tests cover only the logic that can break quietly:
  - the round budget and forced finish;
  - refusing a truncated tool call;
  - argument validation;
  - one budget unit per turn.

  No UI tests.

---

## 9. Model and provider

- **Kimi-K3.1-Pro stays the tutor model.** It made no errors on the 2026-12-04 grammar comparison.
  Phase 0 checks that Nebius passes `tools` / `tool_choice` through for it, including streamed
  tool-call deltas and with thinking set to "low".
- **Fallback if native tool calling is unreliable:**
  - Each round asks for a structured step instead, through the `zodResponseFormat` already used in
    `feedback.ts`: `{ "tool": …, "args": … }` or `{ "answer": … }`.
  - It works with any model on Nebius.
  - The cost is that the final answer cannot stream until the last round.
- **Turn off parallel tool calls at first.** Two independent lookups in one round are fine later,
  once the eval shows the model uses them sensibly.

---

## 10. Cost and speed (rough)

All tutor calls are on Nebius, so this needs no separate approval. The estimate is still worth
stating up front.

- **No tool needed:** one call, as today. The prompt is a little shorter once the notebook moves
  behind a tool.
- **One lookup:** two calls. The second resends the first call's input plus a tool result of
  about 15 lines. That is roughly 2× the input tokens and about the same output.
- **Worst case:** 3 tool rounds plus the forced answer, about 4× the input tokens. The round
  budget caps it.
- **Overall:** if about half of the questions use one tool, tutor token spend is roughly
  **1.3–1.8× today's**. Phase 0b measures the real mix.
- **Speed:** a lookup adds one model round before the first answer word, about 2–4 s with
  thinking on. The "Looking up…" line covers that wait. A question with no tool should be as fast
  as today, which the eval checks.

---

## 11. Risks

| Risk | What we do |
|---|---|
| The model calls tools it doesn't need, so it is slower and costs more | Tool descriptions say "use when". The eval counts "tool called when none was needed". The round budget caps the damage. |
| Tool calling on Nebius is flaky | Phase 0 checks it before any product code; the structured-step fallback is ready. |
| A turn runs past `maxDuration` | Per-round timeout, 3-round budget, forced finish. |
| The history tool returns too much | Paged, at most 10 lines a page, shortened by the hook. |
| Profile summary misleads the model (stale or thin data) | The snapshot says how many data points each line rests on, such as "3 errors in 2 submissions". Sources with no data are left out. |

---

## 12. Open questions for you

1. After the TCF tutor, which surface comes first: **writing** (Phase 4) or **speaking** (Phase 5)?
2. Should the learner see the tool steps ("Looking up *fermer*…"), or only the answer?
3. Should `speaking_profile` also shape TCF tutor examples, or only writing and speaking?
