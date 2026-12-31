# Writing and Speaking UI pass

2026-12-31. An audit of the Writing and Speaking pages found eight problems. The user picked the
layout of the feedback page (essay on the left, errors on the right) and left the other calls to
Claude. This note records those calls, so they can be checked or reversed one by one.

## What changed

| Page | Before | After |
|------|--------|-------|
| Writing feedback | First error about 1.5 screens down | Essay stays in view on the left, errors on the right |
| Writing bank, exam (Tâche 3) | Documents scroll away while writing | Documents and answer side by side from `xl` |
| Writing exam list | 28 months open at once | Only the newest, started and filtered months are open |
| Speaking home | Quick start opened the paid simulation | Quick start opens a random prompt in the pronunciation lab |
| Pronunciation lab | The script shown twice, recording below it | One list of sentences, each with its microphone |
| Speaking bank | A solid blue button on every card; filters lost on return | Quiet buttons; filters live in the URL |

## Calls made

**Writing**

- The "Same slip again" card is gone. The matching error now says how often it came up and what was
  written last time. Its "Practice" button (a whole new task) is only on Progress; the micro-drill
  stays on the error. This replaces that part of the 2026-12-13 design.
- Examples and the rule sit behind "Show correction". Praise comes after the errors.
- Home, history and feedback show the bank's current wording of a task. An older answer can show
  newer wording than the learner saw.
- `.reading-prose` moved to the `components` layer, so a size class next to it now works. The quiz
  import preview gets the smaller text its code already asked for.
- "Task bank" is now "Writing bank". "Start" on exam sets is outlined, in Listening and Reading too;
  only "Continue" is solid.

**Speaking**

- Quick start no longer leads to the simulation, because each run uses paid speech services. The
  simulation is still one click away on every Tâche 2 prompt, when it is enabled.
- "Practise with Claude" shows only to the user the connector acts for (`hasConnector`). Its links
  prefill the chat through `?q=`, which is not documented for the web version, so the text also says
  what to ask.
- The lab has no "Start practice" step. The first recording starts the session; "Finish" saves it.
  Recording again after "Finish" starts a new run and clears the old scores.
- The lab's title is the scenario name, with the French prompt below it as text.
- The simulation's other voice is labelled "Partner"; it was always "Receptionist", whoever it played.
- "Tâche 2" and "practised" are used everywhere instead of "Task 2" and "practiced".

## Not changed

- The website exam simulation stays on hold.
- The pet can cover text on a phone. Its position is saved per browser, so it was left alone.
