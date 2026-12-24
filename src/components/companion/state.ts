/** The pet's state machine and geometry. Pure; shared by the provider and the pet. */

/** What the duck shows. Each name has its pose and motion under `.pet-duck` in globals.css. */
export type PetMood =
  | "idle" | "listen" | "think" | "talk" | "sleep"
  | "done" | "spill" | "right" | "wrong" | "party" | "wake" | "hop" | "hello" | "sip" | "walk";
/** What the tutor is doing right now; it lasts until something changes. */
export type TutorState = "idle" | "listen" | "think" | "talk";
/** What a tutor surface reports. */
export type TutorActivity = TutorState | "done" | "spill" | "saved";
/** Plays once over the tutor state. `look` is a word look-up; it shows the `listen` pose. */
export type Reaction = "look" | "hop" | "done" | "spill" | "right" | "wrong" | "party" | "wake" | "hello" | "sip" | "walk";

export const REACTION_MS: Record<Reaction, number> = {
  look: 1300, hop: 1400, done: 1600, spill: 3000, right: 1800, wrong: 2400,
  party: 2400, wake: 2000, hello: 2000, sip: 2400, walk: 6000,
};

/** What the duck says with a reaction. A no-break space goes before ! and ?, as French spells it. */
export const REACTION_BUBBLES: Partial<Record<Reaction, string>> = {
  done: "Voilà\u00a0!", spill: "Oups\u00a0!", right: "C'est ça\u00a0!", wrong: "On réessaie\u00a0?",
  party: "Santé\u00a0!", wake: "Fini\u00a0!", hop: "Noté\u00a0!", hello: "Bonjour\u00a0!",
};

export type AskTarget = { questionId: string; chosen: number | null; revealed: boolean; locked: boolean };
export type CompanionTab = "dictionary" | "ask";
export type CompanionState = {
  sleeping: boolean;
  /** The page has text the learner reads or answers: no walking across it. */
  still: boolean;
  panelOpen: boolean;
  tab: CompanionTab;
  tutor: TutorState;
  reaction: Reaction | null;
  /** Left alone, the duck takes turns: a sip of coffee, then a walk. */
  nextIdle: "sip" | "walk";
  ask: AskTarget | null;
};
export type CompanionEvent =
  | { type: "page"; ask: AskTarget | null; sleeping: boolean; still?: boolean }
  | { type: "leavePage" }
  | { type: "togglePanel" }
  | { type: "openPanel"; tab?: CompanionTab }
  | { type: "closePanel" }
  | { type: "tutor"; activity: TutorActivity }
  | { type: "react"; reaction: Reaction }
  | { type: "settle" }
  | { type: "idleTimeout" };

/** Below this width the companion panel is a bottom sheet and the pet is smaller. */
const SHEET_BELOW = 768;

/** 80 px, where its expressions are readable; 64 px on phones, where it would cover more of the question. */
export function petSize(viewportWidth: number): 64 | 80 {
  return viewportWidth < SHEET_BELOW ? 64 : 80;
}

/** The way a pet at `petX` looks to face the middle of the screen. */
export function facingInward(petX: number, viewportWidth: number): "left" | "right" {
  return petX + petSize(viewportWidth) / 2 > viewportWidth / 2 ? "left" : "right";
}

export const INITIAL_STATE: CompanionState = { sleeping: false, still: false, panelOpen: false, tab: "dictionary", tutor: "idle", reaction: null, nextIdle: "sip", ask: null };

const tabFor = (tab: CompanionTab, ask: AskTarget | null): CompanionTab => (tab === "ask" && !ask ? "dictionary" : tab);

/** The one thing the duck shows: sleep first, then the running reaction, then the tutor. */
export function petMood(s: CompanionState): PetMood {
  if (s.sleeping) return "sleep";
  if (s.reaction === "look") return "listen";
  return s.reaction ?? s.tutor;
}

/** Nothing is going on, and the page has no text to read or answer: the duck may greet, sip or walk. */
export function canWander(s: CompanionState): boolean {
  return petMood(s) === "idle" && !s.panelOpen && !s.ask && !s.still;
}

export function companionReducer(s: CompanionState, e: CompanionEvent): CompanionState {
  if (e.type === "page") {
    const next = { ...s, ask: e.ask, still: e.still ?? false, sleeping: e.sleeping, tab: tabFor(s.tab, e.ask) };
    if (e.sleeping) return { ...next, panelOpen: false, tutor: "idle", reaction: null };
    // Still on the exam page but no longer asleep: the exam was handed in.
    if (s.sleeping) return { ...next, tutor: "idle", reaction: "wake" };
    if (e.ask?.questionId !== s.ask?.questionId) return { ...next, tutor: "idle", reaction: null };
    // What the duck does on its own stops where there is text to read.
    const wandering = s.reaction === "hello" || s.reaction === "sip" || s.reaction === "walk";
    return next.still && wandering ? { ...next, reaction: null } : next;
  }
  if (e.type === "leavePage") {
    return { ...s, ask: null, still: false, sleeping: false, tab: tabFor(s.tab, null), tutor: "idle", reaction: null };
  }
  if (s.sleeping) return s;
  switch (e.type) {
    case "togglePanel":
      return { ...s, panelOpen: !s.panelOpen, reaction: null };
    case "openPanel":
      return { ...s, panelOpen: true, tab: tabFor(e.tab ?? s.tab, s.ask), reaction: null };
    case "closePanel":
      return { ...s, panelOpen: false };
    case "tutor":
      if (e.activity === "saved") return companionReducer(s, { type: "react", reaction: "hop" });
      if (e.activity === "done" || e.activity === "spill") return { ...s, tutor: "idle", reaction: e.activity };
      // Every key typed reports `listen`: the same state back means no render.
      if (e.activity === s.tutor) return s;
      return { ...s, tutor: e.activity, reaction: isBusy(e.activity) ? null : s.reaction };
    case "react":
      return isBusy(s.tutor) || s.reaction === e.reaction ? s : { ...s, reaction: e.reaction };
    case "settle":
      return { ...s, reaction: null };
    case "idleTimeout":
      return canWander(s) ? { ...s, reaction: s.nextIdle, nextIdle: s.nextIdle === "sip" ? "walk" : "sip" } : s;
  }
}

/** While the tutor thinks or talks, only the end of its answer changes the duck. */
function isBusy(tutor: TutorState): boolean {
  return tutor === "think" || tutor === "talk";
}

/** `streak` is the question's confident correct answers in a row, this one included; the third makes it "stable". */
export function answerReaction(correct: boolean, streak: number): "right" | "wrong" | "party" {
  if (!correct) return "wrong";
  return streak === 3 ? "party" : "right";
}

/** Keeps a pet of `size` px fully inside the viewport, optionally reserving bottom space for mobile nav bars. */
export function clampPosition(
  p: { x: number; y: number },
  viewport: { w: number; h: number },
  size: number,
  bottomInset = 0,
): { x: number; y: number } {
  return {
    x: Math.min(Math.max(p.x, 0), Math.max(viewport.w - size, 0)),
    y: Math.min(Math.max(p.y, 0), Math.max(viewport.h - size - bottomInset, 0)),
  };
}

export const PANEL_WIDTH = 380;
const PANEL_MAX_HEIGHT = 560;
const MARGIN = 16;
const GAP = 8;

export type PanelPlacement =
  | { sheet: true }
  | { sheet: false; /** Level with the pet, not above or below it. */ beside: boolean; left?: number; right?: number; top: number; width: number; height: number };

/**
 * Where the companion panel opens: toward the middle of the screen from the pet, clamped
 * fully inside the viewport. When there is no room above or below without covering the
 * pet, it opens beside the pet instead, so the pet stays free to drag. Below 768 px it is
 * a bottom sheet instead.
 */
export function panelPlacement(pet: { x: number; y: number }, viewport: { w: number; h: number }): PanelPlacement {
  if (viewport.w < SHEET_BELOW) return { sheet: true };
  const height = Math.min(PANEL_MAX_HEIGHT, viewport.h - 6 * MARGIN);
  const clampX = (v: number) => Math.min(Math.max(v, MARGIN), viewport.w - PANEL_WIDTH - MARGIN);
  const clampY = (v: number) => Math.min(Math.max(v, MARGIN), viewport.h - height - MARGIN);
  const size = petSize(viewport.w);
  const onRight = facingInward(pet.x, viewport.w) === "left";
  const below = pet.y + size / 2 < viewport.h / 2;
  const stacked = clampY(below ? pet.y + size + GAP : pet.y - GAP - height);
  const coversPet = stacked < pet.y + size && stacked + height > pet.y;
  if (!coversPet) {
    return onRight
      ? { sheet: false, beside: false, right: clampX(viewport.w - pet.x - size), top: stacked, width: PANEL_WIDTH, height }
      : { sheet: false, beside: false, left: clampX(pet.x), top: stacked, width: PANEL_WIDTH, height };
  }
  const top = clampY(pet.y + size / 2 - height / 2);
  return onRight
    ? { sheet: false, beside: true, right: clampX(viewport.w - pet.x + GAP), top, width: PANEL_WIDTH, height }
    : { sheet: false, beside: true, left: clampX(pet.x + size + GAP), top, width: PANEL_WIDTH, height };
}
