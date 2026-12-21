# Speaking home layout — organise by Tâche, match Writing

Short design (small change). Approved approach: re-lay out the Speaking home
(`src/app/(main)/speaking/page.tsx`) around the three exam Tâches, the way the Writing
home does with `TaskPracticeCard`.

## Why

The user's complaint: on the Speaking home, "I don't know which entry to click".

- The three top cards are split by *feature* (question bank, Task 2 simulation,
  pronunciation lab), while a learner thinks by *exam task*. Each feature applies to
  some Tâches and not others, so every card is a guess.
- The cards have three different inner layouts (stat tiles in two, none in the third).
- The long "Pronunciation lab" list at the bottom reads `speaking_prompts`, a second
  prompt source next to the OPAL bank. Opening a bank prompt in the lab or a
  simulation inserts it into `speaking_prompts` (`source: "opal"`), so that list grows
  with use and mixes samples with bank prompts.
- Writing already uses "Task practice · Train by task"; Speaking looks like a different
  product beside it.

Data today: bank has 331 unique Tâche 2 and 300 unique Tâche 3 prompts, 113 exam
sets. `speaking_prompts` holds 1 Tâche 1 sample, 2 T2 samples (one is the original
simulation scenario), 1 T3 sample, plus OPAL prompts written when opened.

## Goals / non-goals

- Goal: one way in per Tâche; the practice mode (simulation or pronunciation lab) is
  chosen on the prompt, where the bank card already offers both.
- Goal: same structure and components as the Writing home.
- Goal: the home has a fixed number of entries; it does not grow with prompts.
- Non-goal: restyling the bank page (`/speaking/bank`) or the Task 2 page
  (`/speaking/task-2`); revisit after this ships.
- Non-goal: schema or migration changes.
- Anti-goal: hiding pronunciation practice from guests, for whom it is the only
  speaking practice without AI.

## Approaches considered

1. **Organise by Tâche, mirror Writing (picked).** Task-practice hero with Quick start
   and three Tâche tiles, then an equal pair of cards. Consistent with Writing; fixed
   entries. Cost: Tâche 1 has no bank prompts, so its tile goes straight to the lab.
2. One primary entry ("pick a prompt from the bank") plus two small links. Simplest
   page, but hides simulation and the lab and does not match Writing.
3. Keep three feature cards, enlarge the bank card, shrink the list to practiced
   prompts. Smallest diff, but keeps the feature-vs-task split that causes the
   confusion.

## Layout

```
Speaking
Expression orale · 631 prompts · 113 exam sets

[ Task practice · Train by task ]
  Quick start panel │ Tâche 1          │ Tâche 2          │ Tâche 3
                    │ Entretien dirigé │ Interaction      │ Point de vue
                    │ ~2 min · no prep │ 2 min prep + 3:30│ 4:30 · no prep
                    │ → lab            │ 12 / 331 ▬▬      │ 3 / 300 ▬

[ Exam sets ]                [ Recent practice ]
```

### Task practice card

- Same structure as `practice/_components/task-practice-card.tsx`: gradient
  Quick-start panel on the left, three tiles on the right, inside `HomeCard`.
- **Tâche 2 / 3 tiles** link to `/speaking/bank?tab=t2` / `?tab=t3`. They show
  `practiced / total` with the same progress bar as Writing.
- **Practiced** = distinct bank prompts (in the user's scope) with at least one
  *completed* `speaking_sessions` row, through `speaking_prompts.tcf_speaking_task_id`.
  This counts both pronunciation-lab sessions and simulations: `startSimulation`
  links its prompt to the bank task and `finishSimulation` sets the session
  `completed`. This is the same join `listSpeakingBankData` already uses for
  `practicedCount`.
- **Tâche 1 tile** has no bank. It links to the lab for the Tâche 1 prompt in
  `speaking_prompts` (`/speaking/<id>/script`) and shows a duration hint instead of
  progress. If there is no Tâche 1 prompt, the tile renders without a link.
- **Quick start**: for users with the `ai` feature (and the simulation enabled), a
  button that picks a random *unpracticed* in-scope Tâche 2 prompt and opens
  `/speaking/task-2?task=<id>` (falls back to any Tâche 2 prompt when all are
  practiced). Without AI, the button reads "Browse Tâche 2" and links to the bank.
  *(Claude's call: simulation is the closest rehearsal of the exam.)*
- Guests with TCF scope `sample` see counts for the free sets, as the bank does.
  With scope `none`, Tâche 2/3 tiles show no counts and link to the bank, which
  already explains access.

### Exam sets card

`HomeCard` titled "Exam sets", linking to `/speaking/bank?tab=sets`, with a
`StatTile` of the set count and the newest month (`formatMonth`). It replaces the old
"Question bank" card. *(Builder's call: what, if anything, goes in a second tile;
keep it to data already loaded.)*

### Recent practice card

`HomeCard` titled "Recent practice": the user's latest 4 speaking sessions, newest
first — simulations in any state (they resume from their page), lab sessions only
when completed (an unfinished lab run cannot be resumed), each a tile with prompt title, mode
("Simulation" / "Pronunciation"), date, and a link. Simulations link to
`/speaking/sessions/<id>` (that page leads on to its feedback). Lab sessions have no
page of their own — their scores show inline in the script workbench — so they link
to `/speaking/<promptId>/script` and show the session's overall score when completed.
Empty state: one line pointing at Quick start. Guests (no AI) have no simulations, so
they see only lab sessions.

### Removed

- The three feature cards (Question bank, Exam simulation, Pronunciation lab).
- The `#pronunciation-lab` section and `PromptList` (delete
  `_components/prompt-list.tsx` if nothing else uses it). The T2/T3 sample prompts in
  `speaking_prompts` are no longer listed on the home; every user can still open bank
  prompts (free sets for guests) in the lab.

## Constraints

- Follow `HomeCard`, `StatTile`, `BigNumber`, `Button` and the Writing home's spacing
  (`max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12`, `space-y-5`, `lg:grid-cols-2`).
- Server actions only; a new summary action may live in
  `src/lib/actions/tcf-speaking.ts` and must call `requireFeature("speaking")`.
- No tests for the UI (project preference). Verify with `npx tsc --noEmit`,
  `npm run lint`, and the page in the browser as a guest and as a member.

## Left to the builder

- Exact copy for tile hints and empty states.
- Whether Quick start's random pick reuses `pickRandomBankTask2Id` with an
  "unpracticed first" option or a new small action.
