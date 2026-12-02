/** The pet's state machine and geometry. Pure; shared by the provider and the pet. */

export type PetMood = "idle" | "reach" | "hop" | "sleep" | "stroll";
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

export const PET_SIZE = 64;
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
      return { ...s, mood: "reach" };
    case "marked":
      return { ...s, mood: "hop" };
    case "settle":
      return { ...s, mood: "idle" };
    case "idleTimeout":
      return s.mood === "idle" && !s.panelOpen && !s.ask && !s.still ? { ...s, mood: "stroll" } : s;
  }
}

/** Keeps a pet of `size` px fully inside the viewport. */
export function clampPosition(p: { x: number; y: number }, viewport: { w: number; h: number }, size: number): { x: number; y: number } {
  return {
    x: Math.min(Math.max(p.x, 0), Math.max(viewport.w - size, 0)),
    y: Math.min(Math.max(p.y, 0), Math.max(viewport.h - size, 0)),
  };
}
