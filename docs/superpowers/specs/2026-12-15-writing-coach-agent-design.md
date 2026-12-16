# AI Writing Coach Agent (TCF Tâche 1) — Design

**Status:** Proposal (v2, revised after architecture audit).  
**Date:** 2026-12-15.  
**Builds on:** TCF writing task bank (`src/app/tcf/_components/writing-bank-runner.tsx`), scenario metadata (`src/lib/tcf-writing/constants.ts`), exam-style feedback (`src/lib/ai/feedback.ts`), and the AI tutor agent proposal (`docs/superpowers/specs/2026-12-13-ai-tutor-agent-design.md`).

---

## 1. Intent

An A1/A2 learner practicing TCF Canada **Expression écrite — Tâche 1** (a 60–120 word message) often cannot write the response cold. Existing writing feedback only runs *after* submission.

This adds an **idea-driven AI writing coach** inside the Task bank for Tâche 1. Instead of walking through a rigid template or pre-generated task hints, the coach starts from the learner's own ideas (in English, Chinese, French, or a mix), checks them against the Tâche 1 rubric and scenario metadata, and guides the learner sentence by sentence in short, conversational turns.

---

## 2. Goals, Non-goals, Anti-goals

**Goals**
- Coach a learner through a Tâche 1 task above their solo writing level, one sentence at a time.
- Tailor every plan, tense explanation, and key expression to *the learner's own ideas* rather than generic greetings/fillers.
- Keep turns short and scannable (3–5 lines, one teaching point per turn).
- Align coaching with TCF Canada's rubric, `tcf_writing_scenarios` metadata, and the 4 `exam_review` criteria in `src/lib/ai/feedback.ts` (`task`, `organisation`, `vocabulary`, `grammar`).
- Persist sessions across page reloads and feed the final submission through the existing writing feedback pipeline so errors still reach the error archive and repeated-mistake card.

**Non-goals (first release)**
- No coaching inside timed **Mock exams** (Task bank only).
- No Tâche 2 or Tâche 3 support yet (revisit after Tâche 1 proves out).
- No shared pre-computed task prep across users (every session is built from the learner's ideas).
- No AI access for guests (`docs/superpowers/specs/2026-12-14-guest-no-ai-design.md`).
- No writes to frozen review tables (`review_*`, `practice_*`).

**Anti-goals**
- **Never write the learner's answer for them.** The learner attempts each sentence first; nothing enters the real submission box without the learner typing it themselves.
- **No walls of text.** Do not dump full grammar lessons or multi-error lists in one turn.
- **No exam text or source names in git.**

---

## 3. Why an Agent — and Hard vs. Soft Guardrails

A fixed workflow cannot predict how many parts the learner's story has, which tenses or idiomatic phrases their content requires, or when they will add ideas, ask side questions, or jump between parts.

Because streaming chat cannot reliably censor phrasing mid-stream in code, guardrails are split explicitly:

| Type | Enforced by | Rules |
|---|---|---|
| **Hard guardrails** | Server & client code | • Word counts come only from shared `countWords` (`src/lib/cefr.ts`, updated to ignore standalone French punctuation tokens like ` !` / ` ?`).<br>• `IdeaMap` updates are validated with Zod before DB write.<br>• `lock_sentence` rejects locking if the learner has not sent an attempt since the part opened, or if `french` is empty.<br>• Max **3 tool rounds** per user turn; abort incomplete tool JSON on `finish_reason: "length"`.<br>• Max **40 user turns** per coaching session.<br>• The real `WritingForm` textarea is never auto-populated by the agent. |
| **Soft guardrails** | System prompt + Phase 0 eval | • Replies stay ≤5 lines and teach one concept at a time.<br>• Learner writes first (give phrases or a fill-in-the-blank frame, never a finished topical sentence upfront).<br>• **One fix per try** when checking a learner's sentence.<br>• Fading support: frames on early sentences → phrase cues only on later sentences. |

---

## 4. TCF Canada Tâche 1 Rubric & Scenario Metadata

Existing `tcf_writing_scenarios` metadata (`category`, `register`, `format` from `src/lib/tcf-writing/constants.ts`) is passed directly into the coach's system snapshot so the model does not guess format or audience:

- **Categories:** `INV` (invite/propose), `DESC` (describe/recommend), `AD` (ads/public posts), `INSTR` (instructions), `NARR` (narrate past events), `FORMAL` (formal requests).
- **Audience & Pronoun:** `SCENARIO_REGISTERS` has 4 values (`friend`, `colleagues`, `public`, `formal`), mapped in `IdeaMap` to `audience` + `pronoun: "tu" | "vous" | "impersonal"` (e.g. a `public` ad may address *vous* collectively or use impersonal constructions without *Salut*).
- **Format:** `reply` vs. `free`.

Hidden rubric checklist (matching `exam_review` in `src/lib/ai/feedback.ts`):

| Criterion | What the coach enforces behind the scenes |
|---|---|
| **Task & Register** (`task`) | Every required action in the prompt is covered; greeting/closing match `audience` and `format`; pronoun (*tu* / *vous* / impersonal) stays consistent; target **80–110 words** (safe buffer inside 60–120). |
| **Organisation** (`organisation`) | Logical progression (opening → main details → closing/call-to-action) with simple connectors (*d'abord, ensuite, mais, donc, en plus*). |
| **Vocabulary** (`vocabulary`) | 2–3 idiomatic, story-specific phrases per part (e.g. *aller à la pêche*, *chez mon oncle*), avoiding repetitive generic adjectives. |
| **Grammar** (`grammar`) | Clean, accurate simple sentences over error-prone complex ones; explicit tense contrast where needed (e.g. *passé composé* for actions vs. *imparfait* for background/weather) and basic agreements. |

---

## 5. UX Layout & Conversation Flow

### Layout (avoiding a 3-column squeeze)
`WritingBankRunner` already sits inside `PracticeShell` with a `320px` left `WritingBankSidebar` and a `max-w-3xl` main column. Adding a third side column would crush 13–14" laptop viewports. Instead, the main column switches cleanly between two modes below `WritingPrompt`:

1. **Coach mode** (when *"Coach me first"* is active):
   - **Top:** Compact collapsible `IdeaMap` progress bar / accordion (parts, word budget, locked count).
   - **Body:** Coach chat stream + composer. (`WritingForm` is collapsed while coaching.)
   - Header actions: *Resume / Start over* and *Exit to answer box*.
2. **Rewrite & Submit mode** (default, and automatically entered after `finish_coaching`):
   - **Top:** Coached **Phrase Kit & Structure strip** (key phrases + part outline). Includes a toggle **"Peek my coached sentences"** (read-only view of the learner's own locked sentences with copy disabled, preventing an A1 "rewrite cliff" while still requiring manual typing).
   - **Body:** Standard `WritingForm` wired to `submitWritingBankTask`.

### Conversation flow

```mermaid
flowchart TD
  A["Click 'Coach me first' (0 AI calls)"] --> B["UI renders Yes / No prompt: Do you have ideas?"]
  B -->|"No"| C["1st AI call: 3–4 content-only ideas (no French vocab/grammar)"] --> D
  B -->|"Yes"| D["Learner dumps ideas in any language"]
  D --> E["Agent calls update_idea_map + checks prompt, register & 80–110 word target"]
  E --> F["Ask 1–2 gap questions if ideas are thin or miss a required point"]
  F --> G["Sentence-by-sentence loop: teach tense/phrases → learner tries → 1 fix in reply → lock_sentence"]
  G -->|"new idea / side question"| E
  G -->|"part locked"| H{"All parts done?"}
  H -->|"no"| G
  H -->|"yes"| I["finish_coaching → switch to Phrase Kit + WritingForm"]
  I --> J["Learner types final message → existing feedback pipeline"]
```

Note: The initial *"Do you already have ideas? [Yes] [No]"* card is rendered deterministically by the client with **zero AI calls**; the model is invoked only once the learner submits their ideas or clicks *"No, give me ideas"*.

---

## 6. Persistence, `IdeaMap` Schema, and Agent Tools

### Database tables
`tcf_tutor_messages` has a non-null FK to `tcf_questions.id` and cannot be reused. Add two user-owned tables (`uuid` PK with `defaultRandom()`, `timestamp(..., { withTimezone: true })` so `owned-tables.ts` picks them up automatically for isolation and guest cleanup):

1. `tcf_writing_coach_sessions`
   - `id`, `user_id`, `tcf_writing_task_id` (FK → `tcf_writing_tasks.id`, cascade)
   - `status`: `"active" | "completed" | "abandoned"`
   - `raw_ideas`: `text` (preserves the learner's original/appended idea dumps outside the chat sliding window)
   - `idea_map`: `jsonb.$type<IdeaMap | null>()`
   - `turn_count`: `integer` (capped at 40)
   - `created_at`, `updated_at`
2. `tcf_writing_coach_messages`
   - `id`, `user_id`, `session_id` (FK → `tcf_writing_coach_sessions.id`, cascade)
   - `role`: `tcfTutorRoleEnum` (`"user" | "assistant"`)
   - `content`: `text` (final visible text only; tool calls/results are not persisted across turns)
   - `part_id`: `text` (nullable — tracks whether the learner has attempted the active part)
   - `created_at`

Opening a task loads the latest `active` (or `completed`) session for `(user_id, tcf_writing_task_id)`; *"Start over"* marks the old session `abandoned` and creates a fresh one.

### `IdeaMap` schema

```ts
type IdeaMap = {
  taskCheck: {
    asks: string;
    audience: "friend" | "colleagues" | "public" | "formal";
    pronoun: "tu" | "vous" | "impersonal";
    mustCover: string[];
    wordTarget: [number, number]; // default [80, 110] inside [60, 120]
  };
  parts: Array<{
    id: string;
    role: "opening" | "main" | "ending";
    ideas: string[]; // learner's ideas for this part
    tenses: Array<{ name: string; why: string }>;
    keyPhrases: Array<{ fr: string; meaning: string; trap?: string }>;
     connector?: string; // e.g. "Ensuite," / "En plus,"
    wordBudget: number;
    status: "todo" | "coaching" | "done";
    draft?: string; // locked French sentence(s) written by the learner
  }>;
  focusPartId: string | null;
};
```

### Agent tools (no `check_sentence` tool)
Sentence checking is the model's normal streamed reply—making it a tool would add a redundant second LLM round and 2–4 s of latency on every try. Tools are strictly for **state mutation** or **external data lookup**:

| Tool | Purpose |
|---|---|
| `update_idea_map` | Create or revise `IdeaMap` (and append to `raw_ideas` if new ideas arrived). Validated via Zod. |
| `lock_sentence` | Save the learner's accepted French sentence(s) to `part.draft`, mark `status: "done"`, advance `focusPartId`, and return `{ partWords, totalDraftWords, target: [80, 110] }` computed by `countWords`. |
| `finish_coaching` | Code checks that every part has a `draft` and reports final `totalDraftWords` against `[60, 120]`; marks session `completed` and switches UI to Rewrite mode. |
| `lookup_dictionary` / `conjugate_verb` | Phase 2: ground meanings and verb forms in Sundew's Wiktionary / conjugation engine (zero AI cost). |
| `search_my_history` | Phase 2: fetch relevant recurring writing errors from the learner's error archive. |

### Streaming protocol
Extend NDJSON events (`src/lib/tcf/tutor/ndjson.ts`) with `{ type: "tool_status", label: string }` and `{ type: "idea_map", ideaMap: IdeaMap, sessionStatus: "active" | "completed" }` alongside `delta`, `done`, and `error`.

---

## 7. Model, Context Window, Budget & Per-Task Cost Estimate

### Model & bounded context
- **Model:** `MODELS.tutor` (`moonshotai/Kimi-K3.1-Pro`) with `TUTOR_REASONING` (`"low"`).
- **Context sent each call** (keeps input flat at ~2.0–2.5k tokens regardless of session length):
  1. Static system prompt + rubric + tool schemas (~1,100 tokens, prefix-cache friendly).
  2. Task prompt + `scenario` metadata + `raw_ideas` + current `IdeaMap` JSON (~500 tokens).
  3. Last **12 messages** (6 user/assistant pairs, matching `THREAD_RESEND_LIMIT = 12`, ~550 tokens avg).
  4. If `focusPartId` has had ≥3 learner turns with no `lock_sentence`, inject a one-line system reminder so `IdeaMap` never silently desyncs from the chat.

### Budget accounting (`AI_DAILY_LIMITS`)
`getChatAI(bucket)` consumes 1 unit on every SDK lookup (`src/lib/access/ai-guard.ts`). In `src/lib/access/limits.ts`, `generate` is 30/day and `tutor` is 40/day. To prevent a single 23-call coaching session from burning ~60% of a member's `tutor` bucket (and to avoid double-charging tool rounds):
- Add a dedicated bucket `coach: 5` (5 coached sessions/day for members; admins/owner unlimited).
- Charge `assertAiAllowed("coach")` **once when starting a session**; individual turns inside an active session call `requireFeature("tcf")`, verify `canUse(user.access, "ai")`, enforce `turn_count <= 40`, and invoke `getChatAI(null)` (preserving guest defense and `guard-coverage.test.ts`).

### Cost estimate for 1 Tâche 1 session
Reference Nebius pricing: **Kimi K3.1 Pro** at \$2.00 / 1M input, \$10.00 / 1M output; **DeepSeek V4.1 Flash** (`MODELS.feedback`) at \$0.15 / 1M input, \$0.60 / 1M output.

For a typical Tâche 1 (~90 words across 5 parts / ~7 sentences):
- **0 calls** for the deterministic Yes/No opening.
- **~15 learner turns** (~7 plain coaching/correction turns = 7 calls; ~8 tool-using turns for `update_idea_map`, `lock_sentence` ×6, `finish_coaching` = 16 calls) → **~23 tutor calls total**.
- **Tokens:** `23 × ~2,250` ≈ **52k input tokens**; `23 × ~250` (~115 visible + ~135 `low` thinking) ≈ **5.8k output tokens**.
- **Final submission grading:** 1 `MODELS.feedback` call ≈ \$0.0005.

| Session profile | User turns / LLM calls | Tokens (in / out) | `Kimi K3.1 Pro` cost | *(Comparison: `DeepSeek V4.1 Flash`)* |
|---|---|---|---|---|
| **Quick (smooth A2)** | ~10 turns / ~16 calls | ~35k / ~4.0k | **~\$0.11** | *~\$0.008* |
| **Typical Tâche 1** | **~15 turns / ~23 calls** | **~52k / ~5.8k** | **~\$0.16** | *~\$0.010* |
| **Heavy A1 (many retries)** | ~22 turns / ~32 calls | ~74k / ~8.0k | **~\$0.23** | *~\$0.016* |

*(With automatic prefix caching on the static system+tools prefix, actual Kimi K3.1 Pro spend typically drops another ~15–25%, to roughly **\$0.12–\$0.14** per Tâche 1.)*

---

## 8. Phased Plan

| Phase | Scope | Verification |
|---|---|---|
| **0. Eval & Provider Check** | Verify Nebius streaming tool calls on `MODELS.tutor` (`TUTOR_REASONING = "low"`). Run a CLI eval on 5–10 Tâche 1 scenarios checking: ≤5-line replies, `audience`/`pronoun` accuracy across all 4 `SCENARIO_REGISTERS`, tense choice, one fix per try, and zero full-answer leaks. | Eval script passes quality & token-budget checks before building UI. |
| **1. Core Coach (Tâche 1)** | Fix punctuation token handling in `countWords` (`src/lib/cefr.ts`) and reuse in `WritingForm`; add `tcf_writing_coach_sessions` & `tcf_writing_coach_messages` + `coach` budget bucket; build streaming route, `update_idea_map` / `lock_sentence` / `finish_coaching`, and Coach/Rewrite modes (with read-only Peek toggle) in `WritingBankRunner`. | Complete a Tâche 1 session end-to-end, reload mid-session to verify persistence, rewrite in `WritingForm`, and confirm normal feedback + error archive run. |
| **2. Grounding & Notebook Loop** | Wire `lookup_dictionary`, `conjugate_verb`, and `search_my_history`; add *"Save phrase to notebook"* button writing to `tcf_notes` (adding optional `source_writing_task_id`, never touching frozen `review_*` tables). | Phrases save to `tcf_notes` and appear in notebook cloze review; history warnings match real error-archive rows. |
| **3. Expand (Optional)** | Extend to Tâche 2 (120–150 words) once Tâche 1 coaching feels natural. | — |
