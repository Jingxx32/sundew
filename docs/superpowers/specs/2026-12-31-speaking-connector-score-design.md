# A score and a summary for speaking practice with Claude

Design, written and approved by the user 2026-12-31.

Builds on `2026-12-24-speaking-connector-practice-design.md` and replaces one of its rules: "no score
or level". The website exam simulation (2026-12-25) stays on hold.

## Why

The user prepares for the TCF Canada speaking test and wants to practise in Claude, through the Sundew
connector, without paying for an API. Today a practice ends with goals and corrections only, and
Tâche 1 is missing. The user wants it to end with a score and a summary that come close to what the
real exam would give.

## How the real exam is rated

From FEI's examiner manual (version Q, December 2025) and candidate manual (version R, November 2026):

- Each Tâche gets one level, from "A1 not reached" to C2. Two people rate independently. The final
  mark out of 20 is computed from those six levels; the formula is not published.
- Criteria: linguistic (vocabulary, grammar, fluency and pronunciation), pragmatic (interaction,
  structure and coherence), sociolinguistic (it fits the situation).

| Mark | 0 | 1 | 2–5 | 6–9 | 10–13 | 14–17 | 18–20 |
|---|---|---|---|---|---|---|---|
| Level | A1 not reached | A1 | A2 | B1 | B2 | C1 | C2 |

NCLC for speaking uses the same table as writing (`src/lib/tcf-writing/nclc.ts`; checked on canada.ca,
2026-12-31): 10–11 is NCLC 7, 12–13 is 8, 14–15 is 9.

## Goals

- **One Tâche** (1, 2 or 3): practice as today, then a level, a mark and a summary.
- **Mock exam:** the three Tâches in one chat, by the official rules, then a mark out of 20 and NCLC.
- Every judgement quotes the user's own words, so they can check it.
- The result is saved on Sundew. There the user can record up to one minute and see Azure's
  pronunciation and fluency scores next to the mark.
- No paid call. Claude runs on the user's plan; the Azure Speech resource is on its free tier (F0,
  5 audio hours a month, confirmed by the user).

## Not in this version

- Pronunciation or fluency in the mark. Claude only sees text. Azure's 0–100 scores have no official
  TCF equivalent, so they are shown beside the mark and never mixed into it.
- A clock. Claude cannot measure time in a chat; the mock exam goes by the amount said.
- Saving the conversation, the errors archive, other users: as in the 2026-12-24 design.
- The Readiness estimate, and the old Tâche 2 pilot (`/speaking/task-2`). Both stay as they are.

**What would make this a failure:** marks that flatter, marks that jump between two similar
practices, or a mock exam so long or strict to run that the user stops halfway.

## Approaches

1. **Claude fetches the rating grid when the role-play is over, then rates (picked by the user,
   2026-12-31).** The grid is fresh when it is needed and costs nothing in other chats. One more step.
2. **The grid inside the existing tool description.** One step less, but every chat carries it, and it
   is far back by the time Claude rates.
3. **Claude rates, and a Nebius model rates again.** Closest to FEI's two raters, but it uses an API and
   Claude would have to send the whole conversation back.

Weak point of 1: the examiner rates its own conversation and may be kind. The rules below and the
rating check before release are there for that.

## What the user sees

**In the chat.** "Let's practise Tâche 3" works as today, with its interruptions and its help. "Let's
take a full mock exam" starts the exam. When the role-play ends, Claude rates, saves, and then says:
the level and mark, what decided it, the corrections, and one thing to work on. In a practice it then
has the user say the weakest part again.

**On Sundew** (numbers invented):

```
‹ Speaking
Mock exam with Claude · December 31

  11 / 20 · B2 · NCLC 7
  Estimate from the text of the conversation. Pronunciation and fluency are not part of it.

  Summary        …

  Tâche 1  B2 · 12   why …   Next time …
  Tâche 2  B1 · 9    why …   Next time …   Goals ✓ ✓ –      [the prompt]
  Tâche 3  B2 · 12   why …   Next time …   Goals ✓ ✓ ✓ –    [the prompt]

  Vocabulary     B2   comment   « your words »
  Grammar        B1   …
  Interaction    B2   …
  Structure      B2   …
  Situation      B2   …

  Corrections    You said … / Better … / Why …

  Pronunciation  Answer once more, out loud, for up to a minute.   [ Record ]
                 Accuracy 78 · Fluency 71    your words, coloured by score
```

A single practice has the same page with one Tâche and no NCLC, because one Tâche does not make an
exam mark.

| Place | Change |
|---|---|
| Speaking, "Practise with Claude" | Buttons: Mock exam, Tâche 1, Tâche 2, Tâche 3; the line now promises an estimated mark |
| Speaking, Recent practice | A practice shows "B2 · 12/20"; an exam is one line, "11/20 · NCLC 7". Not rated: the goals, as today |
| Speaking bank, Today, heatmap | No change in code. An exam counts as three practices, one per Tâche |

## The mock exam

| | Claude does | It ends when |
|---|---|---|
| Tâche 1 | Asks open questions on three themes, one at a time, following up on the answers | 5 or 6 answers |
| Tâche 2 | Shows the prompt, lets the user prepare, then plays the role in one or two sentences per answer, at most a third of the talking | The user closes, or about 10 questions |
| Tâche 3 | Reads the question, then mostly listens; asks for precision two or three times | The user concludes, or about 450 words |

- Claude cuts in for one reason only: an answer that sounds learned by heart. It asks politely for
  something personal. The tougher examiner stays in practice.
- No hints, corrections or remarks on how it is going. If the user is stuck, Claude asks an easier
  question once, then moves on.
- By voice, a pause can end the user's turn. If an answer is clearly unfinished, Claude only says
  "Oui, continuez." At the start it suggests push-to-talk on the phone.
- Tâche 1 has no prompts in the bank. Sundew draws three themes from a short list written for it:
  family and friends, work or studies, daily routine, tastes and free time, a past event, home and
  neighbourhood, plans, travel.
- Tâches 2 and 3 come from the bank like in practice: at random among the least practised.
- If the user stops early, the finished Tâches are rated and saved, without an overall mark.

## Rating

**Order.** Claude fetches the grid, rates the five criteria over the whole conversation, each with a
level, one comment and one quote. Then it gives each Tâche a level and a mark inside that level's band,
with one sentence on what decided it.

**Rules sent with the grid:**

- Count only what the user said unaided. Leave out anything said after a hint or a correction, text
  that sounds recited, and the repeat at the end.
- No quote that shows a level, no such level: take the one below.
- The text may come from speech recognition. Ignore spelling, punctuation, endings that cannot be heard
  (*mange / mangent*), and odd words that sound like the right one. In a trial, a clear recording of
  "ce cours" came back as "secours".
- Do not judge pronunciation or fluency. Do not soften a mark to encourage.
- Too little to rate: fewer than three questions in Tâche 2, or about 60 words in Tâche 1 or 3. Save it
  without a rating.
- Tell the user no level or mark before Sundew has returned it.

**The grid** is the five criteria by the six levels, one short line each, in our own English words.
FEI's text is copyrighted and this repository is public, so nothing is copied from it. The manual has no
row for the sociolinguistic criterion; that line follows the Common European Framework: tu or vous,
register, politeness, openings and closings.

**Sundew computes the rest:** the level from the mark, the exam mark as the rounded average of the three
Tâches, and NCLC. The average is our estimate, and the page calls the result an estimate. All three
Tâches must be rated for an exam mark.

## Connector

| Tool | Change |
|---|---|
| `get_speaking_task` | Also takes `tache: 1` and then returns three themes instead of a prompt, ignoring `topic`, `repeat` and `skip`. Its description now ends with rate, save, give the feedback, repeat the weakest part |
| `get_speaking_exam` | New, read-only, no input. Returns an id, three themes, one Tâche 2 and one Tâche 3 prompt. Its description holds the exam rules |
| `get_speaking_grid` | New, read-only, no input. Returns the grid, the rules and the mark bands |
| `record_speaking_practice` | New input, below |

`record_speaking_practice`:

| Input | Meaning |
|---|---|
| `practiceId` | From `get_speaking_task` or `get_speaking_exam` |
| `kind` | `practice` (exactly one Tâche) or `exam` (one to three) |
| `taches` | Per Tâche: `tache`, `taskId` (2 and 3 only), `met` (goals, 2 and 3 only), `nextFocus`, and `rating`: `level` (`below_A1`, `A1` … `C2`), `mark` (0–20), `reason`. No `rating` when there was too little to rate |
| `criteria` | `vocabulary`, `grammar`, `interaction`, `structure`, `situation`: each `level`, `comment`, `quote`. Left out when nothing was rated |
| `corrections` | `said`, `better`, `why`: at most 3 in a practice, 5 in an exam |
| `summary` | Two or three sentences |

- Comments, reasons, summary and `nextFocus` are saved in English like the rest of the site; quotes and
  corrected sentences in French. In the chat Claude uses the user's language.
- Refused with a message Claude can act on: a mark outside its level's band, the same Tâche twice, a
  goal of another Tâche, a `taskId` of another Tâche, ratings without criteria.
- Saving again with the same id replaces that practice or exam, as today, and only the user's own. For an
  exam this also drops a pronunciation score already recorded for it. Claude saves before it gives
  the feedback, so a user who leaves early loses nothing.
- Returns the level and mark per Tâche, the exam mark and NCLC, the goals missing, and the link.

## Data

One migration that only adds:

- `tcf_speaking_exams`: `id`, `user_id`, `mark` (null without three ratings), `review`, `created_at`.
- `speaking_sessions.exam_id`: null for a practice; deleting an exam deletes its sessions.

Each Tâche is one `speaking_sessions` row (`chat_practice`, completed) pointing at its prompt, so the
bank's "Practiced" count works for exams too. Tâche 1 has no prompt. Its `report` becomes
`{ version: 2, tache, met, nextFocus, rating: { mark, reason } | null, review | null }`, where `review`
is `{ criteria | null, corrections, summary }`. In an exam the review is on the exam and null here.

Only marks are stored; level and NCLC are derived. Version 1 needs no support: the live database had no
`chat_practice` row on 2026-12-31. Count again before the release.

The "last time" reminder in `get_speaking_task` reads `report.nextFocus` per Tâche, so it picks up exams
without a change.

## Pronunciation recording

- The recorder and the WAV check take a limit: 30 seconds as today, 60 here. One minute is 1.9 MB,
  under Vercel's 4.5 MB.
- A new route scores it with the existing unscripted Azure function, for the owner of a completed
  `chat_practice` session, behind the `ai` feature. An exam uses the session of its last Tâche.
- The transcript and scores are saved as a `speaking_turns` row; the page shows the latest one. The
  audio is not kept. Right after recording, the user can play it back in the browser.
- Timing, tried 2026-12-31 with a synthetic voice: 47.5 seconds of speech took 22.5 seconds to score.
  Expect about 30 for a full minute; our Azure call gives up after 45. The page says so while it waits.
- The five free hours are shared with the Pronunciation Lab and every member who uses it. When they are
  used up or Azure fails, the page says it could not score the recording. The
  mark is not affected.

## Code

- `src/lib/tcf-speaking/rating.ts` (new, pure): bands, level from mark, exam mark, criteria, the grid.
- `practice.ts`, `practice-service.ts`, `connector.ts`: the new inputs, Tâche 1, exams.
- `/speaking/practice/[sessionId]` and `/speaking/exams/[examId]` share their sections. A session that
  belongs to an exam redirects to the exam.
- `getSpeakingHome`: Recent practice leaves out sessions with an `exam_id` and merges in the exams.
- `nclcForScore` is reused as it is; its comment says it covers speaking too.
- `docs/operations/vocabulary-connector.md` and `CLAUDE.md` are updated in the same change.

## Checks

1. `npm run typecheck`, `npm run lint`, `npm test`. New tests, pure rules only: bands, exam mark and
   NCLC, no exam mark with a Tâche missing.
2. Local run through a real MCP client, counts shown to the user: every tool; each refusal; a practice
   and an exam each saved twice and found once; both pages opened; one recording scored. The database
   is production, so the test rows are listed and deleted after the user's OK.
3. **Rating check, before release.** Four invented Tâche 3 candidates written for A2, B1, B2 and C1,
   each rated three times by a fresh Claude that does not know the target. No API: it runs in this
   coding session on the user's plan. Pass: each candidate's middle mark
   is in the target level, no rating is more than one level off, and the three marks of one candidate are
   at most 2 apart. If not, the grid's wording changes and the check runs again.
4. **By the user:** one mock exam by voice on the phone. Claude's help page says voice mode can use
   connected tools, but does not mention custom connectors. If it cannot reach Sundew: start in text,
   do the role-play by voice in the same chat, save in text.

The rating check shows that marks are steady and in the right order, not that they match FEI: both the
candidates and the ratings come from Claude. FEI does publish graded speaking samples, but their terms
forbid copying or recording them, so they are not used. The only real test is an official result. If
the user has one or gets one, compare it and shift the grid.

## Release

Apply the migration to production after the user's OK, then push `main`, which deploys. In Claude,
reconnect the Sundew connector so the two new tools appear, and set them to "Always allow".

## Decisions

- **User:** connector only, no paid API; an end score and summary close to the exam; Claude rates with
  the grid fetched at the end; Azure is on the free tier.
- **Shown to the user before writing:** practice and mock exam as two modes, Tâche 1 by Claude, the
  average as exam mark, text-only mark with the recording beside it, a quote for every comment.
- **Proposed here:** the level per criterion, the amounts that end a Tâche, prompts from the whole bank
  and not from one exam set, saving before the feedback, no audio kept, the minimum needed for a rating.
- **Left to the builder:** wording of the descriptions and grid lines, and page details within existing
  components.
