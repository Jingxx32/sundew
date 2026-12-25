# Speaking practice with Claude, through the Sundew connector

Design, approved 2026-12-24.

## Why

The TCF Canada speaking exam is a conversation: the examiner answers, asks back, contradicts and
cuts in. Sundew has 614 prompts (a third-party collection, not official) but no comfortable way to
rehearse that, and its speaking pages are hardly used so far.

The user split the work in two (2026-12-24):

- **Claude connector: practice.** No clock. This document.
- **Website: exam simulation.** Timed, spoken, real interruptions. A later design.

Both use the same prompts, the same goals per Tâche and one history.

## Goals

- In any Claude chat, "let's practise TCF speaking, Tâche 3" starts a role-play on a prompt from
  the user's bank, with Claude as the examiner.
- The examiner does not just listen: it challenges, asks for clarification and leaves the plan.
- A practice ends when its goals are met, not when time runs out.
- The result shows up on Sundew, and the next practice starts from the last weak point.

## Not in this version

- Timing, scores, NCLC levels, and any comment on pronunciation or fluency. Claude only sees text,
  even in voice mode, so it cannot judge them. They belong to the website simulation.
- Tâche 1. The bank has no Tâche 1 prompts; it needs its own small design.
- Saving the whole conversation. It stays in the Claude chat.
- Sending speaking mistakes to the errors archive. Its rows must belong to a written submission,
  and voice transcription hides or invents mistakes.
- Other users. The connector still has one key for one user.

**What would make this a failure:** Claude writes the answer for the user, corrects every sentence
until the conversation dies, or needs so many steps to start that the user stops using it.

## Approaches

1. **Two more tools on the existing connector, results stored as speaking sessions (picked).**
   Nothing new to set up in Claude, and the bank's "Practiced" mark and the Today heatmap work
   without extra code. Cost: one small migration and one new page.
2. **A "copy for Claude" button on each prompt.** No connector work and it fits any assistant, but
   nothing comes back to Sundew, so it cannot build on the last practice. Still a good fallback.
3. **A practice chat inside Sundew.** Full control of the page, but every turn costs API money and
   it rebuilds a chat that Claude already does better.

For storage, a separate table was considered. It would need its own code for the heatmap, the
bank mark and the recent list, which `speaking_sessions` already feeds.

## What a practice looks like

The prompts below are invented for this document; they are not from the bank.

**Tâche 3**

> **User:** Let's practise Tâche 3.
> **Claude:** *(gets a prompt)* « Tous les enfants devraient apprendre à réparer un vélo à l'école.
> Qu'en pensez-vous ? » Take the time you need. Answer in short parts, one idea at a time.
> **User:** Je suis d'accord parce que c'est utile et…
> **Claude:** Utile, d'accord. Mais utile à qui, exactement ?
> **User:** Aux familles qui n'ont pas beaucoup d'argent…
> **Claude:** Pourtant, l'école manque déjà de temps pour les maths. Que supprimeriez-vous ?
> … position, two arguments, one objection answered …
> **Claude:** *(leaves the role)* What you managed, three corrections, then one thing to say again.

**Tâche 2.** Claude plays the "je" of the prompt. The user opens the conversation and asks the
questions. Claude answers in one or two sentences, never offers everything at once, and once per
practice gives a vague answer or asks something back, so the user has to react.

### Goals that end a practice

| Tâche 2 | Tâche 3 |
|---|---|
| At least five questions on different points | A clear position |
| At least two follow-ups that build on an answer | Two arguments, each with a concrete example |
| Opens and closes the conversation, with the right *tu* or *vous* | One objection answered: grant a part of it, then defend the position |
| | A closing sentence |

Five questions is the exam's own minimum for Tâche 2. The rest is our reading of the marking
criteria (interaction, structure), not an official list. Claude keeps count silently. The user can
stop at any time; what was reached is saved.

### Interruptions

- Tâche 3: at least two per practice, the first one before the first argument is complete.
- Kinds: ask what a word means, contradict, or ask something unprepared when an answer sounds
  learned by heart. Never announced, at most two sentences, always in role.
- "Don't interrupt me today" turns them off for that chat.
- **Limit:** Claude cannot speak while the user is still typing or talking; it can only react at
  the end of a turn. That is why the user is asked to answer in short parts. Cutting in
  mid-sentence is for the website simulation.

### Help, on request or when the user is stuck

One step at a time: an easier question, then three to five key words, then one sentence frame with
a gap. Never a finished answer. After the practice Claude may improve the user's own sentences, but
does not write a model answer to memorise.

### After the role-play

In the language the user writes in, French for the examples:

1. Which goals were met.
2. At most three corrections: the user's words, a better version, why in one line. Mistakes that
   block understanding come first.
3. One redo: the user says the weakest part again.
4. Claude saves the practice and names one thing to work on next time.

During the role-play Claude does not correct. If a sentence cannot be understood, it says so in
role, as an examiner would.

## Voice

Claude's [help page](https://support.claude.com/en/articles/11101966-use-voice-mode) says voice mode
can use connected tools and speaks French (beta). It does not say whether that includes custom
connectors. So the flow must work both ways:

- **If it works:** the whole practice by voice. Both tools should be set to "Always allow".
- **If not:** ask for the prompt in text, switch to voice for the role-play, return to text to save.

## Connector

Both tools join the server at `/api/mcp`. How to run a practice goes in the tool description, as
with `get_words`: every client reads it. The server's own instructions grow by one paragraph, so
Claude knows Sundew covers speaking too.

### `get_speaking_task` (read-only)

| Input | Meaning |
|---|---|
| `tache` | 2 or 3, required |
| `topic?` | Free text in French or English, matched without case or accents against the prompt, its translation, its scenario title and its category name |
| `repeat?` | Take a prompt already practised with Claude, oldest first; with `topic`, a particular one |

Returns a new `practiceId`; the prompt (id, French text, English translation, category, scenario
title); how often it was practised; and `lastFocus`, the "next time" lines of the last three
practices of this Tâche.

- Shows each question once: reworded copies are never offered.
- Picks at random among prompts not practised yet, then among the least practised. "Another one" is
  the same call with `skip`, the id of the prompt just shown.
- If no prompt matches `topic`, it returns the categories with their counts so Claude can offer them.

### `record_speaking_practice` (writes)

| Input | Meaning |
|---|---|
| `practiceId`, `taskId` | From `get_speaking_task` |
| `met` | Codes of the goals reached. Tâche 2: `five_questions`, `follow_ups`, `open_close`. Tâche 3: `position`, `two_arguments`, `objection`, `closing` |
| `corrections` | 0 to 3 of `{ said, better, why }`, each at most 200 characters |
| `nextFocus` | One line in English, at most 200 characters |

- Called once, after the redo or when the user stops. If the user never answered, nothing is saved.
- `practiceId` becomes the session's id, so a repeated call replaces that practice and never adds a
  second one. An id that belongs to another user or another kind of session is refused. It only replaces a
  practice of the same prompt; practising a prompt again takes a new `practiceId`.
- A goal code of the other Tâche is refused, with a message Claude can act on.
- `why` and `nextFocus` are written in English, like the rest of the site.
- Returns the goals still missing and the link to the record.

## Data

- `speaking_mode` gets one more value, `chat_practice` (a migration that only adds).
- One `speaking_sessions` row per practice: `status` completed, `scores` empty, `prompt_id` through
  the same upsert the bank uses, and `report` as
  `{ version: 1, tache, met, corrections, nextFocus }`.
- Start and end are both the time of saving. A practice has no clock, so no duration is shown.

## On the site

| Place | Change |
|---|---|
| Speaking, Recent practice | "With Claude · Dec 24", "3 of 4 goals", opens the record |
| `/speaking/practice/<id>` | New read-only page, below |
| Speaking bank | None: "Practiced 1×" counts it already |
| Today | The Speaking card names it "Practice with Claude"; the heatmap counts it already |
| Readiness | None: it reads scores, and there are none |

```
‹ Speaking
Practice with Claude · Tâche 3 · December 24

  [ the prompt in French ]
  English translation

  Goals          ✓ Position   ✓ Two arguments   ✓ Objection   – Closing sentence

  Corrections    You said     …
                 Better       …
                 Why          …

  Next time      Finish with one sentence that sums up your position.
```

The page uses the `speaking` permission, not `ai`: it only shows saved text.

## Code

- `src/lib/tcf-speaking/connector.ts`: the two tools, added to the server by one call.
- `src/lib/tcf-speaking/practice.ts`: goal codes and labels, input checks, choice of prompt.
- The helpers in the vocabulary server (`json`, `failed`, `guarded`) move to a shared file.
- The prompt upsert in `openSpeakingBankPrompt` becomes a function that takes the task, shared by
  the bank and the connector.
- The environment variables keep their `VOCAB_CONNECTOR_` names. Renaming them means editing Vercel
  for no gain; the operations page says they cover speaking too.
- When the connector opens to other people, `get_speaking_task` must respect guest and member
  access, as the bank does.

## Cost and risk

- Sundew makes no AI or speech call, so there is no API cost. The conversation uses the user's
  Claude plan.
- A leaked key would also let someone read the speaking prompts and add practice records.
- Claude may drift: correct too early or stop challenging. The rules live in one tool description,
  so changing them is a text edit and a deploy.

## Release

1. Ship the bank changes already on this branch first, so each release can be checked alone. The
   connector then builds on the same prompt upsert they changed.
2. Apply the migration to the production database, after the user's OK, then deploy.
3. In Claude, check that the two tools appear under the Sundew connector. If they do not, reconnect
   it. Set both to "Always allow".

## Checks

- `npm run typecheck`, `npm run lint`, `npm test`. One new test: goal codes against their Tâche.
- Local run through a real MCP client, counts shown to the user: list the tools; get prompts for both
  Tâches, a topic that matches and one that does not; save a practice twice and find one row; open
  its page. Then delete that one test row, after the user's OK, because the database is production.
- In Claude, by the user: one typed Tâche 3 and one Tâche 2 by voice on the phone. This settles the
  voice question above and shows whether the interruptions feel right.

**Worth continuing if** the user completes about five practices in the first two weeks. If not, find
out why before building the website simulation.

## Decisions

- **User:** connector for untimed practice, website for the exam simulation; the examiner must
  interrupt; fix the bank first.
- **Proposed here, approved with this design:** the goals per Tâche; no model answers; three corrections at the end
  and none during; no Tâche 1; no transcript saved; mistakes stay out of the errors archive.
- **Left to the builder:** wording of the tool descriptions and page details within existing
  components.
