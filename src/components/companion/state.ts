/** The pet's state machine and geometry. Pure; shared by the provider and the pet. */

/** What the duck shows. Each name has its pose and motion under `.pet-duck` in globals.css. */
export type PetMood =
  | "idle" | "listen" | "think" | "talk" | "sleep"
  | "done" | "spill" | "right" | "wrong" | "party" | "wake" | "hop" | "hello" | "sip" | "walk";
export type AskTarget = { questionId: string; chosen: number | null; revealed: boolean; locked: boolean };
export type CompanionTab = "dictionary" | "ask";
export type CompanionState = {
  sleeping: boolean;
  /** The page has text the learner reads or answers: no strolling across it. */
  still: boolean;
  panelOpen: boolean;
  tab: CompanionTab;
  mood: PetMood;
  ask: AskTarget | null;
};
export type CompanionEvent =
  | { type: "page"; ask: AskTarget | null; sleeping: boolean; still?: boolean }
  | { type: "togglePanel" }
  | { type: "openPanel"; tab?: CompanionTab }
  | { type: "closePanel" }
  | { type: "lookedUp" }
  | { type: "marked" }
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

export const INITIAL_STATE: CompanionState = { sleeping: false, still: false, panelOpen: false, tab: "dictionary", mood: "idle", ask: null };

const tabFor = (tab: CompanionTab, ask: AskTarget | null): CompanionTab => (tab === "ask" && !ask ? "dictionary" : tab);

export function companionReducer(s: CompanionState, e: CompanionEvent): CompanionState {
  if (e.type === "page") {
    const still = e.still ?? false;
    if (e.sleeping) return { ...s, ask: e.ask, still, sleeping: true, panelOpen: false, mood: "sleep", tab: tabFor(s.tab, e.ask) };
    return { ...s, ask: e.ask, still, sleeping: false, mood: s.sleeping ? "idle" : s.mood, tab: tabFor(s.tab, e.ask) };
  }
  if (s.sleeping) return s;
  switch (e.type) {
    case "togglePanel":
      return { ...s, panelOpen: !s.panelOpen, mood: "idle" };
    case "openPanel":
      return { ...s, panelOpen: true, tab: tabFor(e.tab ?? s.tab, s.ask), mood: "idle" };
    case "closePanel":
      return { ...s, panelOpen: false };
    case "lookedUp":
      return { ...s, mood: "listen" };
    case "marked":
      return { ...s, mood: "hop" };
    case "settle":
      return { ...s, mood: "idle" };
    case "idleTimeout":
      return s.mood === "idle" && !s.panelOpen && !s.ask && !s.still ? { ...s, mood: "walk" } : s;
  }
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
  | { sheet: false; left?: number; right?: number; top: number; width: number; height: number };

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
      ? { sheet: false, right: clampX(viewport.w - pet.x - size), top: stacked, width: PANEL_WIDTH, height }
      : { sheet: false, left: clampX(pet.x), top: stacked, width: PANEL_WIDTH, height };
  }
  const top = clampY(pet.y + size / 2 - height / 2);
  return onRight
    ? { sheet: false, right: clampX(viewport.w - pet.x + GAP), top, width: PANEL_WIDTH, height }
    : { sheet: false, left: clampX(pet.x + size + GAP), top, width: PANEL_WIDTH, height };
}
