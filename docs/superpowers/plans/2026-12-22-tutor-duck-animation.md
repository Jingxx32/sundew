# Tutor Duck Animation: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Sundew duck acts like the tutor: it listens, thinks and talks along with the chat, and reacts to answers, exams and saved cards.

**Architecture:** The PNG becomes a layered SVG driven by one `data-mood` attribute and CSS keyframes. The pure reducer in `state.ts` keeps a lasting tutor state and a short reaction apart, and `petMood()` picks what to show. Pages and tutor panels only report events; they never choose a pose.

**Tech Stack:** Next.js 16.2.4, React 19, Tailwind 4 and plain CSS keyframes in `globals.css`, `node:test` through `tsx --test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-tutor-duck-animation-design.md`
**Approved art:** `docs/superpowers/specs/2026-12-22-tutor-duck-reference.html` ("the reference" below)

## Global Constraints

- No AI calls, database changes, new dependencies, sounds or settings.
- The logo keeps `sundew-duck-512.png`. Do not delete or edit that file.
- One duck acts at a time: the page duck from 768 px up, the live chat avatar below 768 px.
- Pet size: 80 px from 768 px up, 64 px below.
- With `prefers-reduced-motion` nothing animates; poses and bubbles still change.
- Colours are tokens: `--primary`, `--brand-flower`, `--surface`, `--foreground`. No raw values.
- Unit tests only for pure rules in `state.ts`. No UI tests.
- Work on branch `feat/tutor-duck`, one commit per task, no `Co-Authored-By` or "Generated with" trailers. Ask before pushing or merging.
- The local app uses the production database. Test as a **guest** on a free set (G-1 or G-2); guest data is deleted after 7 days.

## Review Focus

1. The learner answers while the tutor is still replying: the duck keeps talking, and shows no right/wrong. Test in Task 3.
2. The learner changes question, or closes the writing coach, mid-reply: the duck returns to idle, never stuck thinking, no spill. Test in Task 3; browser check in Tasks 4 and 7.
3. An exam starts while a reaction is playing: the duck sleeps at once, and nothing resumes when the learner leaves. Test in Task 3.
4. A position saved by the old 64 px duck at the window edge: the 80 px duck is still fully on screen. Test in Task 2.
5. The browser blocks local storage: the duck does not say hello on every page. Browser check in Task 6.

## Files

| File | Role |
|---|---|
| `src/components/companion/duck-art.tsx` (new) | The SVG drawing only |
| `src/components/companion/pet-sprite.tsx` | Mood, facing, static or moving |
| `src/components/companion/state.ts` | All rules: moods, reactions, sizes, placement |
| `src/components/companion/companion-provider.tsx` | Dispatching, the reaction timer, `useTutorActivity` |
| `src/components/companion/pet.tsx` | The page duck, its bubble, the daily hello |
| `src/components/companion/companion-panel.tsx` | Tells the tutor panel whether its avatar acts |
| `src/app/globals.css` | Poses and keyframes, replacing the `.pet-*` block |
| `tutor-panel.tsx`, `drill-runner.tsx`, `writing-coach-panel.tsx`, `writing-bank-runner.tsx` in `src/app/tcf/_components/` | Report events |

---

## Step 1 of the spec: new duck

### Task 1: Layered duck with today's behaviour

**Files:** Create `duck-art.tsx`. Modify `pet-sprite.tsx`, `state.ts`, `pet.tsx`, `src/app/globals.css`, `src/app/tcf/_components/tutor-panel.tsx`. Test `src/components/companion/state.test.ts`.

**Produces:**
- `type PetMood = "idle" | "listen" | "think" | "talk" | "sleep" | "done" | "spill" | "right" | "wrong" | "party" | "wake" | "hop" | "hello" | "sip" | "walk"` in `state.ts`. `PetSpriteMood` is removed; its users import `PetMood`.
- `DuckArt({ mood, shadow, animated }: { mood: PetMood; shadow: boolean; animated: boolean })`
- `PetSprite` keeps its current props.

- [ ] **Step 1:** In `state.test.ts`, rename the expected moods: `"reach"` → `"listen"`, `"stroll"` → `"walk"`. Run `npx tsx --test src/components/companion/state.test.ts`. Expected: FAIL on those moods.
- [ ] **Step 2:** In `state.ts`, use the new `PetMood` and return `listen` for `lookedUp` and `walk` for `idleTimeout`. Update the `"stroll"` check in `pet.tsx`. Run the test again. Expected: PASS.
- [ ] **Step 3:** Write `duck-art.tsx` by converting `duckSvg()` from the reference to JSX. Keep every path, group name and nesting level. Root: `<svg viewBox="0 0 512 512" aria-hidden="true" className="pet-duck size-full" data-mood={mood} data-static={animated ? undefined : "true"}>`. Skip the `.ground` ellipse when `shadow` is false. Per-path widths must stay in `style={{ strokeWidth }}`: as attributes, the `.ln` rule would override them.
- [ ] **Step 4:** In `globals.css`, replace the pet block (from the `Sundew pet companion` comment to `@keyframes pet-stroll`) with the reference's duck CSS. Keep `.pet-zz` and its keyframes, but drop `[data-mood="sleep"]` from its rule: the "z z" sits outside the SVG and is only rendered asleep. Rename `.duck` → `.pet-duck`, `[data-s=…]` → `[data-mood=…]`, keyframes `d-…` → `pet-…`. Swap `#23469a`, `#db4431`, `#fff`, `#15294f` for the four tokens and drop `--blue` / `--red`. Add `.pet-duck[data-static], .pet-duck[data-static] * { animation: none !important; transition: none !important; }`. The `!important` is needed because the mood selectors are more specific.
- [ ] **Step 5:** `PetSprite` renders `DuckArt` inside the existing `scaleX(-1)` wrapper. Remove the `<img>`, the shadow span and the steam and sparkle SVGs, which are now in the drawing. Keep the "z z" span.
- [ ] **Step 6:** Run `npm run typecheck && npm run lint && npm test`. Then compare the page duck with the reference for idle, look-up, saved word, 45-second walk and exam sleep, plus the chat avatar while thinking. Expected: same drawing, feet on the ground, no console errors.
- [ ] **Step 7:** Commit: `feat(companion): draw the duck as layered SVG with its feet on the ground`

### Task 2: Size by viewport, and walking inward

**Files:** Modify `state.ts`, `pet.tsx`. Test `state.test.ts`.

**Produces:**
- `petSize(viewportWidth: number): 64 | 80`, replacing `PET_SIZE`; the limit is the existing `SHEET_BELOW` (768).
- `facingInward(petX: number, viewportWidth: number): "left" | "right"`: `left` when the duck's centre is right of the middle.

- [ ] **Step 1:** Add these tests, and replace the desktop expectations in "the panel stays inside the viewport":

```ts
test("the pet is 80 px on desktop and 64 px on phones, and an old saved position still fits", () => {
  assert.equal(petSize(768), 80);
  assert.equal(petSize(767), 64);
  assert.deepEqual(clampPosition({ x: 1216, y: 736 }, { w: 1280, h: 800 }, petSize(1280)), { x: 1200, y: 720 });
});

test("the pet faces the middle of the screen", () => {
  assert.equal(facingInward(1176, 1280), "left");
  assert.equal(facingInward(40, 1280), "right");
});

// the panel stays inside the viewport wherever the pet is
assert.deepEqual(panelPlacement({ x: 1176, y: 696 }, viewport), { sheet: false, right: 24, top: 128, width: 380, height: 560 });
assert.deepEqual(panelPlacement({ x: 1176, y: 330 }, viewport), { sheet: false, right: 112, top: 90, width: 380, height: 560 });
assert.deepEqual(panelPlacement({ x: 1176, y: 420 }, viewport), { sheet: false, right: 112, top: 180, width: 380, height: 560 });
assert.deepEqual(panelPlacement({ x: 40, y: 330 }, viewport), { sheet: false, left: 128, top: 90, width: 380, height: 560 });
assert.deepEqual(panelPlacement({ x: 40, y: 40 }, viewport), { sheet: false, left: 40, top: 128, width: 380, height: 560 });
```

- [ ] **Step 2:** Run the test file. Expected: FAIL, `petSize` is not exported.
- [ ] **Step 3:** Implement both functions and use `petSize(viewport.w)` in `panelPlacement`. In `pet.tsx`, keep the size in state, set in the existing `place()` so that a resize across 768 px updates it. Pass `facing={mood === "walk" ? facingInward(…) : facing}`; no new state is needed.
- [ ] **Step 4:** Run the test file. Expected: PASS. Run typecheck and lint.
- [ ] **Step 5:** In the browser, resize across 768 px, then drag the duck to the left edge and wait for the walk. Expected: the size changes, and it walks right without leaving the window.
- [ ] **Step 6:** Commit: `feat(companion): 80 px duck on desktop, walking toward the middle`

---

## Step 2 of the spec: it reacts

### Task 3: Tutor state and reactions

**Files:** Modify `state.ts`, `companion-provider.tsx`, `pet.tsx`. Test `state.test.ts`.

**Produces, in `state.ts`:**

```ts
export type TutorState = "idle" | "listen" | "think" | "talk";
/** What a tutor surface reports. */
export type TutorActivity = TutorState | "done" | "spill" | "saved";
/** `look` is a word look-up; it shows the `listen` pose. */
export type Reaction = "look" | "hop" | "done" | "spill" | "right" | "wrong" | "party" | "wake" | "hello" | "sip" | "walk";
export const REACTION_MS: Record<Reaction, number> = {
  look: 1300, hop: 1400, done: 1600, spill: 3000, right: 1800, wrong: 2400,
  party: 2400, wake: 2000, hello: 2000, sip: 2400, walk: 6000,
};
export function petMood(s: CompanionState): PetMood; // sleep, else the reaction, else the tutor state
```

- `CompanionState` loses `mood` and gains `tutor: TutorState` and `reaction: Reaction | null`.
- `CompanionEvent` loses `lookedUp` and `marked`, and gains `{ type: "leavePage" }`, `{ type: "tutor"; activity: TutorActivity }` and `{ type: "react"; reaction: Reaction }`.
- In `companion-provider.tsx`: `useTutorActivity(): (activity: TutorActivity) => void`. Its identity is stable, so it is safe in effect cleanups. It fills the role of the callback in spec section 6; a hook lets the tutor and the writing coach share it.

- [ ] **Step 1:** Update the old tests to read `petMood(state)` and to send `react` with `look` or `hop`. The old "waking returns to idle" check now expects `wake`. Add:

```ts
const page = (s: CompanionState, questionId: string | null, sleeping = false) =>
  companionReducer(s, { type: "page", ask: questionId ? { ...ask, questionId } : null, sleeping });
const tutor = (s: CompanionState, activity: TutorActivity) => companionReducer(s, { type: "tutor", activity });
const react = (s: CompanionState, reaction: Reaction) => companionReducer(s, { type: "react", reaction });
const settle = (s: CompanionState) => companionReducer(s, { type: "settle" });

test("a reaction plays over the tutor state, then settles back to it", () => {
  const typing = tutor(awake, "listen");
  assert.equal(petMood(react(typing, "hop")), "hop");
  assert.equal(petMood(settle(react(typing, "hop"))), "listen");
  assert.equal(petMood(react(react(awake, "right"), "hop")), "hop");
});

test("a busy tutor ignores other reactions until it finishes", () => {
  const thinking = tutor(react(awake, "right"), "think");
  assert.equal(petMood(thinking), "think");
  assert.equal(petMood(react(thinking, "wrong")), "think");
  assert.equal(petMood(tutor(tutor(thinking, "talk"), "saved")), "talk");
  assert.equal(petMood(tutor(thinking, "done")), "done");
  assert.equal(petMood(settle(tutor(thinking, "spill"))), "idle");
  assert.equal(petMood(tutor(awake, "saved")), "hop");
});

test("another question stops the tutor state and the reaction; the same question keeps them", () => {
  const q1 = page(awake, "q1");
  assert.equal(petMood(page(tutor(q1, "think"), "q2")), "idle");
  assert.equal(petMood(page(react(q1, "right"), "q2")), "idle");
  assert.equal(petMood(page(react(q1, "right"), "q1")), "right");
});

test("handing in an exam wakes the duck; leaving one does not", () => {
  const exam = page(react(awake, "party"), null, true);
  assert.equal(petMood(exam), "sleep");
  assert.equal(petMood(page(exam, "q1")), "wake");
  const left = companionReducer(exam, { type: "leavePage" });
  assert.equal(left.sleeping, false);
  assert.equal(petMood(left), "idle");
});
```

- [ ] **Step 2:** Run the test file. Expected: FAIL, `petMood` is not exported.
- [ ] **Step 3:** Implement the reducer. Decisions the tests leave open:
  - `leavePage` clears `ask`, `sleeping`, `still`, `tutor` and `reaction`, and runs before the "ignore everything while asleep" check.
  - Opening or toggling the panel clears the reaction, as today, and leaves the tutor state alone.
  - The same reaction arriving while it plays changes nothing; it is not restarted.
  - `idleTimeout` plays `walk` under today's conditions, with "mood is idle" now `petMood(s) === "idle"`.
- [ ] **Step 4:** In the provider, replace `react()`, `settleTimer` and `REACTION_MS` with one effect: when `state.reaction` is set, dispatch `settle` after `REACTION_MS[state.reaction]`. Look-ups dispatch `look`, and saves or marks dispatch `hop`. The unmount cleanup in `useCompanionPage` dispatches `leavePage`. In `pet.tsx`, delete the stroll timer and read `petMood(state)`.
- [ ] **Step 5:** Run `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 6:** In the browser: start an exam on G-1, leave it, start again and hand in. Expected: asleep, then idle after leaving, then a stretch after handing in.
- [ ] **Step 7:** Commit: `feat(companion): separate tutor state from reactions, wake after an exam`

### Task 4: The duck follows the tutor

**Files:** Modify `tutor-panel.tsx`, `companion-panel.tsx`.

**Consumes:** `useTutorActivity()` from Task 3.
**Produces:** `TutorPanel` loses `onStatus` and the `TutorStatus` type, and gains `avatarActs: boolean`. `CompanionPanel` passes `avatarActs={place.sheet}`.

- [ ] **Step 1:** Report activity from `TutorPanel`, always after the existing `aborted` checks:

| Where | Activity |
|---|---|
| `send()` starts | `think` |
| First `delta` that makes `text` non-empty | `talk`, once |
| `done` event received | `done` |
| Each `setFailure(…)` call in `send()` | `spill` |
| Aborted request | nothing |
| Textarea `onChange` and `onFocus` | `listen` with non-blank text, otherwise `idle` |
| Textarea `onBlur`, only when not `streaming` | `idle` |
| `added()` | `saved` |
| Cleanup of the effect that aborts the request | `idle` |

The `streaming` guard matters: disabling the focused textarea can fire `blur` right after `think`.

- [ ] **Step 2:** Avatars: the welcome banner uses `animated={avatarActs}`. The live answer uses `mood={streaming ? "talk" : "spill"}` once it has text and `mood="think"` before that, both with `animated={avatarActs}`. Past answers stay static.
- [ ] **Step 3:** Run `npm run typecheck && npm run lint`.
- [ ] **Step 4:** In the browser at desktop width, as a guest: type (head tilts), send (steam), text arrives (beak moves), finished (nod), add a card (hop). Close the panel mid-answer: the page duck keeps talking. Go to the next question mid-answer: idle, no spill. Go offline mid-answer: spill. The chat avatar never moves.
- [ ] **Step 5:** Repeat one question at 375 px. Expected: the avatar in the sheet acts.
- [ ] **Step 6:** Commit: `feat(tutor): the duck listens, thinks and talks with the tutor`

### Task 5: Right, wrong and milestones

**Files:** Modify `state.ts`, `drill-runner.tsx`, `docs/superpowers/specs/2026-09-05-sundew-playful-minimal-design.md`, `docs/superpowers/specs/2026-11-30-pet-dictionary-design.md`. Test `state.test.ts`.

**Produces:** `answerReaction(correct: boolean, streak: number): "right" | "wrong" | "party"` in `state.ts`.

- [ ] **Step 1:** Add the test, run it, and expect FAIL:

```ts
test("only the third confident correct answer in a row is a milestone", () => {
  assert.equal(answerReaction(false, 0), "wrong");
  assert.equal(answerReaction(true, 0), "right"); // correct, but marked "not sure"
  assert.equal(answerReaction(true, 2), "right");
  assert.equal(answerReaction(true, 3), "party");
  assert.equal(answerReaction(true, 4), "right");
});
```

- [ ] **Step 2:** Implement it. In `choose()`, dispatch `{ type: "react", reaction: answerReaction(correct, nextStreak) }`. The "See summary" button dispatches `party` the first time only, tracked with a ref. `revealAnswer()` dispatches nothing.
- [ ] **Step 3:** Update the two older specs as spec section 7 says: the motion exception, and a pointer from "The pet" to the new spec.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 5:** In the browser as a guest: answer wrong, answer right, then answer one question right three times, reloading in between. Expected: coffee offered, nod, then the beret toss on the third. Answer while the tutor is replying: the duck keeps talking.
- [ ] **Step 6:** Commit: `feat(tcf): the duck reacts to answers and milestones`

---

## Step 3 of the spec: personality

### Task 6: Bubbles, hello and coffee

**Files:** Modify `state.ts`, `pet.tsx`, `globals.css`. Test `state.test.ts`.

**Produces, in `state.ts`:**
- `REACTION_BUBBLES: Partial<Record<Reaction, string>>`: `done` "Voilà !", `spill` "Oups !", `right` "C'est ça !", `wrong` "On réessaie ?", `party` "Santé !", `wake` "Fini !", `hop` "Noté !", `hello` "Bonjour !". Use a no-break space before `!` and `?`.
- `canWander(s: CompanionState): boolean`: awake, `petMood` idle, panel closed, no `ask`, not `still`. `idleTimeout` uses it too.
- `CompanionState.nextIdle: "sip" | "walk"`, starting at `"sip"` and flipped each time `idleTimeout` plays one.
- `PanelPlacement` gains `beside: boolean` when `sheet` is false.

- [ ] **Step 1:** Add `beside` to the placement expectations from Task 2, in order: `false, true, true, true, false`. Change the older idle tests to expect `"sip"` first. Add the test, run the file, and expect FAIL:

```ts
test("left alone, the duck sips, then walks, then sips", () => {
  const idle = (s: CompanionState) => companionReducer(s, { type: "idleTimeout" });
  const first = idle(awake);
  const second = idle(settle(first));
  assert.deepEqual([first, second, idle(settle(second))].map(petMood), ["sip", "walk", "sip"]);
});
```

- [ ] **Step 2:** Implement the four `state.ts` changes. `companion-panel.tsx` reads placement fields one by one, so `beside` needs no change there. Run the file. Expected: PASS.
- [ ] **Step 3:** Render the bubble in `pet.tsx` as a sibling of the button: `aria-hidden`, `lang="fr"`, `pointer-events-none`, `whitespace-nowrap`, same z-index as the duck. It sits on the `facingInward` side, 4 px from the duck, with its top at the duck's top. Hide it when the open panel's placement is `beside`. Style it with existing tokens and a short `pet-say` entrance inside the `no-preference` block.
- [ ] **Step 4:** Daily hello in `pet.tsx`: one second after `canWander(state)` becomes true, compare `localStorage["sundew.pet.hello"]` with today's local date (`YYYY-MM-DD`). If it differs, save today's date first, and dispatch `hello` only if saving succeeded. That way blocked storage means no greeting rather than one on every page.
- [ ] **Step 5:** Run `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 6:** In the browser: clear the key and open Today (one hello), change pages (none). Override `Storage.prototype.setItem` to throw, clear the key and change pages (none). With the duck mid-height and the panel beside it, finish a tutor answer (no bubble). At 375 px, check that the longest bubble, "On réessaie ?", fits and that taps pass through it.
- [ ] **Step 7:** Commit: `feat(companion): French bubbles, a daily hello and a coffee break`

### Task 7: Writing coach

**Files:** Modify `writing-coach-panel.tsx`, `writing-bank-runner.tsx`, `CLAUDE.md`.

**Consumes:** `useTutorActivity()` from Task 3 and `useCompanionPage()`.

- [ ] **Step 1:** In `sendTurn()`, report `think` at the start and `talk` on the first `delta` with text; `tool_status` changes nothing. At the end, report `spill` for `streamError` or a caught non-abort error, `done` when `savedMessageId` is set, and `idle` if the stream ended with neither. The textarea follows the same `listen` / `idle` rules as Task 4. The existing unmount cleanup also reports `idle`, because changing task closes the coach without a page event.
- [ ] **Step 2:** In `WritingBankRunner`, call `useCompanionPage({ still: true })`.
- [ ] **Step 3:** In `CLAUDE.md`, extend the "Dictionary and pet" line: tutor surfaces report through `useTutorActivity`, other reactions are dispatched as `react`, and the rules live in `src/components/companion/state.ts`.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test`.
- [ ] **Step 5:** In the browser on a Tâche 1 task: send one coach message (think, talk, nod), then switch task mid-reply (idle). Leave the page alone for 100 seconds. Expected: no walk and no sip.
- [ ] **Step 6:** Commit: `feat(writing): the duck follows the writing coach`

---

## Acceptance before merging

Report each line with what was seen, not only "passed".

- [ ] `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.
- [ ] Reduced motion on: `document.getAnimations()` shows no running `pet-` animation, and poses still change.
- [ ] At 1280 px and 375 px, on a listening and a reading question: only one duck acts, and neither the duck nor its bubble blocks an answer option.
- [ ] Podcast audio playing on a quiz page, untouched for 100 seconds: no walk or sip.
- [ ] Safari on the Mac and in the iOS Simulator: beak, beret toss and feet look like the reference. A real phone is checked by the author after deployment.
- [ ] `git diff main --stat` lists only the files in this plan, the two new specs and the plan.
