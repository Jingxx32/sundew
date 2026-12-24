# Tutor duck animation: design

**Status:** Draft for approval, 2026-12-22.
**Extends:** section 4 "The pet" of `2026-11-30-pet-dictionary-design.md`.
**Approved art and motion:** `2026-12-22-tutor-duck-reference.html` in this folder. Open it in a browser and click
through the 15 states. The author reviewed the same drawing and movements on 2026-12-22, then asked for the feet to
stand on the ground, which the reference includes.

"Author" marks a decision the author made. "My call" marks one made while writing this, for the author to check.

## 1. Why

The author wants the AI tutor to be more fun: the duck should act like the tutor, not like a sticker next to it.

Three things in the way today:

- The duck is one flat PNG (`pet-sprite.tsx`). It can shift, hop and tilt, but it cannot blink or open its beak.
- The duck on the page does not know what the tutor is doing. `TutorPanel` has an `onStatus` prop that nobody passes,
  so only the small avatar in the chat shows "thinking". Right and wrong answers never reach the duck either.
- Its feet look off the ground. In the PNG only one toe tip touches down, and the shadow sits below it.

## 2. Goals, non-goals, anti-goals

**Goals**
- Each movement tells the learner what the tutor is doing, or answers something the learner just did.
- The duck still looks like the Sundew duck: same outline, colours, beret and espresso.
- Its feet stand on the ground.

**Non-goals**
- No AI calls, database changes, new dependencies, sounds or settings. API cost is zero.
- The logo (header, login, share image) keeps the current PNG. It has no shadow, so the feet are not noticeable there. (My call)
- Notebook review, vocabulary review, conjugation and quizzes do not send right/wrong to the duck yet. (My call)

**Anti-goals**
- The duck walks, or does anything unprompted, while the learner reads, listens or answers.
- Sad or scolding reactions to a wrong answer.
- Celebration for ordinary answers.
- Two ducks acting at the same time.

## 3. Approaches considered

- **A. Layered SVG with CSS keyframes (chosen).** Eyes, beak, jaw, beret, wing, arm, cup, tail, legs and feet are separate
  groups. No dependency, and the drawing plus motion is about 5 KB gzipped, against a 119 KB PNG. The cost was redrawing the
  duck once, which is done.
- **B. Rive.** The smoothest result, but it needs rigging in a separate editor and a runtime download on every page.
- **C. Frame-by-frame images.** The richest expressions, but every new movement means new drawings that can drift in style.

## 4. States

The duck shows one state at a time. A **lasting** state holds until something changes. A **reaction** plays once, then the
duck goes back to its lasting state.

### Lasting

| State | When | What it does |
|---|---|---|
| `idle` | Nothing else applies | Breathes, blinks, wags its tail now and then |
| `listen` | The tutor input has focus and text in it | Tilts its head toward the input |
| `think` | Question sent, no text back yet | Looks up, coffee steams, one foot taps |
| `talk` | Answer text is arriving | Beak opens and closes, wing gestures |
| `sleep` | A timed exam is running | Eyes shut, slow breathing, greyed out, not clickable (as today) |

### Reactions

| State | When | Bubble | Length |
|---|---|---|---|
| `done` | The answer finished | Voilà ! | 1.6 s |
| `spill` | The answer failed or was cut off | Oups ! | 3 s |
| `right` | Correct answer | C'est ça ! | 1.8 s |
| `wrong` | Wrong answer: it offers its coffee | On réessaie ? | 2.4 s |
| `party` | Milestone (below): beret toss, raised cup | Santé ! | 2.4 s |
| `wake` | A listening or reading exam was just handed in | Fini ! | 2 s |
| `hop` | A word was saved or marked, or a notebook card was saved | Noté ! | 1.4 s |
| `hello` | First visit of the day | Bonjour ! | 2 s |
| `sip` | Left alone for a while | none | 2.4 s |
| `walk` | Left alone for a while | none | 6 s |

Looking a word up plays the `listen` pose for 1.3 s with the duck facing the word. It replaces today's `reach`. (My call)

### Exact triggers

- **Milestone** means one of two things: the answer that takes a question to three confident correct answers in a row
  (`nextStreak === 3` in `drill-runner.tsx`, where the question becomes "stable"), or the first time "See summary" opens in a
  round. At a milestone answer, `party` plays instead of `right`.
- **Right and wrong** come from `choose()` in `DrillRunner`, so drills and the TCF review queue both get them. A correct guess
  marked "I'm not sure" still counts as `right`. "Show answer" plays nothing. (My call)
- **Hello** plays once per calendar day per browser, one second after a page opens where the duck is allowed to walk. If the
  first page of the day is a question, an exam or a text, it waits for the next page that qualifies. (My call)
- **Sip and walk** take turns on the existing 45-second idle timer and follow its existing rules: never with the panel open,
  while audio plays, on question pages, or on pages marked `still`. (My call for `sip`)
- **Writing exams** do not play `wake`, because handing in leaves the page. Leaving any exam early does not play it either.

### Which state wins

1. `sleep` beats everything.
2. While the tutor is in `think` or `talk`, reactions are ignored, except `done` and `spill`, which end those states. A new
   `think` cuts a running reaction short.
3. Otherwise the newest reaction replaces the one playing.
4. Moving to another question ends the current reaction and stops the tutor states. The tutor request is already aborted at
   that point, and that abort is not a failure, so there is no `spill`. Handing in an exam also opens the first question's
   review; that does not count as moving, so `wake` plays in full.

## 5. Where the duck acts

**One duck acts at a time.** From 768 px up it is the duck on the page, and avatars in the chat stay still. Below 768 px the
chat is a bottom sheet that covers the page duck, so the avatar next to the live answer acts instead. Avatars on past answers
never move.

**Size.** 80 px from 768 px up, because at 64 px the eyes are too small to read. It stays 64 px on phones, where 80 px would
cover more of the question. (My call: the sample offered 64, 80 and 96.)

**Bubble.** A short French phrase beside the duck, on the side facing the middle of the screen and within the duck's own
height, so it stays clear of a panel above or below. It is skipped when the panel opens beside the duck. It is decorative:
hidden from screen readers, not clickable, marked `lang="fr"`. Phrases are fixed text, and avatars have none.

**Walking.** The planted foot does not slide. The duck faces the middle of the screen before it walks, so it cannot leave
the window, and its short walk replaces today's 96 px stroll.

**Reduced motion.** With `prefers-reduced-motion` nothing animates. Poses and bubbles still change, so the duck still says
what is happening.

## 6. How it fits the code

- **Drawing:** `PetSprite` renders the SVG from the reference file instead of the `<img>`, and keeps its `facing`, `shadow` and
  `animated` props. The shadow becomes part of the drawing so it moves with the feet. Use tokens instead of the sample's
  colours: `--primary` for lines, `--brand-flower` for red, `--surface` for white, `--foreground` for the shadow.
- **Motion:** the keyframes replace the `.pet-*` block in `globals.css` and keep the `pet-` prefix.
- **State:** `state.ts` stays pure. `mood` is split into the tutor's lasting state and the current reaction, and one function
  returns what to show using the order above. Reaction lengths live in one table there, with one timer in the provider that
  also replaces the stroll timer in `pet.tsx`.
- **Size:** `PET_SIZE` becomes a function of viewport width, used by `clampPosition` callers and `panelPlacement`. Saved
  positions are clamped on load already, so they need no migration.
- **Tutor:** `TutorPanel` swaps the unused `onStatus` for a callback that reports `listen`, `think`, `talk`, `idle`, `done`,
  `spill` and "card saved". `CompanionPanel` passes it to the provider and tells the panel whether its avatar should act. The
  panel stays mounted when closed, so the duck keeps thinking or talking if the learner closes it mid-answer.
- **Answers:** `DrillRunner` calls the provider's reaction function from `choose()` and from "See summary".
- **Exams:** today, finishing an exam and leaving its page send the same event. `useCompanionPage` needs a separate event for
  leaving, so that only a finished exam plays `wake`.

**Writing coach (last step).** `WritingCoachPanel` reports the same tutor states, and the page duck acts them out. The coach
gets no duck of its own. The writing bank page also becomes `still`: today the duck can stroll there while someone is
thinking about their text.

## 7. Delivery

Each step works on its own and can ship alone.

1. **New duck.** SVG and motion for the states that exist today, feet on the ground, new size. No new triggers.
2. **It reacts.** Tutor states, right, wrong, milestone, exam hand-in, saved cards. One duck acting at a time.
3. **Personality.** Bubbles, hello, sip, and the writing coach.

Step 2 also updates two older specs. The pet exception in `2026-09-05-sundew-playful-minimal-design.md` says the duck "stays
still while the learner reads, listens or answers"; it should add that short, in-place reactions to the learner's own action
or to the tutor are allowed. Section 4 of `2026-11-30-pet-dictionary-design.md` gets a pointer here.

## 8. Left to the builder

- How to restart a reaction that is triggered again while it is still playing, or whether to simply extend it.
- Bubble styling, within the existing tokens and radii.
- Whether the SVG lives in `pet-sprite.tsx` or its own file.

## 9. Verification

- Unit tests only for the pure rules in `state.ts`: which state wins, finishing versus leaving an exam, and the existing tests
  updated for the new sizes. No UI tests.
- `npm run typecheck`, `npm run lint` and `npm test`.
- In the browser as a **guest** on a free set, because answers are saved to the production database: ask the tutor, cut the
  network mid-answer, answer right and wrong, reach three in a row, save a card, start and hand in an exam, leave an exam early.
- At 375 px and at desktop width, confirm that only one duck acts, and that the duck and its bubble do not block answer options.
- With reduced motion on, confirm that no animation runs.
- In Safari, and on a real phone. The sample was only checked in Chrome.
