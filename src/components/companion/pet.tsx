"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CompanionPanel } from "./companion-panel";
import { useCompanion } from "./companion-provider";
import { PetSprite } from "./pet-sprite";
import { canWander, clampPosition, facingInward, panelPlacement, petMood, petSize, REACTION_BUBBLES } from "./state";

const STORAGE_KEY = "sundew.pet.position";
const HELLO_KEY = "sundew.pet.hello";
const EDGE = 24;
/** Below lg the TCF pages have a fixed Previous/Next bar at the bottom. */
const MOBILE_NAV_CLEARANCE = 76;
const DRAG_THRESHOLD = 4;

function readSaved(): { x: number; y: number } | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const p = raw ? (JSON.parse(raw) as { x?: unknown; y?: unknown }) : null;
    return p && typeof p.x === "number" && typeof p.y === "number" ? { x: p.x, y: p.y } : null;
  } catch {
    return null;
  }
}

function save(p: { x: number; y: number }) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Private windows may refuse storage; the pet just starts in the corner next time.
  }
}

/** True once per calendar day in this browser. Blocked storage means no greeting, not one on every page. */
function firstVisitToday(): boolean {
  const today = new Date().toLocaleDateString("en-CA");
  try {
    if (window.localStorage.getItem(HELLO_KEY) === today) return false;
    window.localStorage.setItem(HELLO_KEY, today);
    return true;
  } catch {
    return false;
  }
}

/** The pet: bottom-right by default, draggable, click opens the companion panel. Desktop only. */
export function Pet() {
  const { state, dispatch, petPosition, setPetPosition, facing } = useCompanion();
  const drag = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [size, setSize] = useState<number>(80);

  useEffect(() => {
    const place = () => {
      const viewport = { w: window.innerWidth, h: window.innerHeight };
      const petPx = petSize(viewport.w);
      const bottomInset = viewport.w < 1024 ? MOBILE_NAV_CLEARANCE : 0;
      const fallback = { x: viewport.w - petPx - EDGE, y: viewport.h - petPx - Math.max(EDGE, bottomInset) };
      setSize(petPx);
      setPetPosition(clampPosition(readSaved() ?? fallback, viewport, petPx, bottomInset));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [setPetPosition]);

  const wanders = canWander(state);
  useEffect(() => {
    if (!wanders) return;
    const timer = setTimeout(() => {
      if (firstVisitToday()) dispatch({ type: "react", reaction: "hello" });
    }, 1000);
    return () => clearTimeout(timer);
  }, [wanders, dispatch]);

  if (!petPosition) return null;
  const mood = petMood(state);
  const inward = facingInward(petPosition.x, window.innerWidth);
  const place = panelPlacement(petPosition, { w: window.innerWidth, h: window.innerHeight });
  // A panel level with the pet sits exactly where the bubble would go.
  const covered = state.panelOpen && !place.sheet && place.beside;
  const bubble = state.reaction && !covered ? REACTION_BUBBLES[state.reaction] : undefined;

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (!petPosition) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startY: e.clientY, originX: petPosition.x, originY: petPosition.y, moved: false };
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    setDragging(true);
    const bottomInset = window.innerWidth < 1024 ? MOBILE_NAV_CLEARANCE : 0;
    setPetPosition(clampPosition({ x: d.originX + dx, y: d.originY + dy }, { w: window.innerWidth, h: window.innerHeight }, size, bottomInset));
  }

  function toggleCompanion() {
    if (state.panelOpen) {
      dispatch({ type: "closePanel" });
    } else if (state.ask) {
      // On question pages, tapping the pet opens AI Tutor directly (Dictionary stays one tap away).
      dispatch({ type: "openPanel", tab: "ask" });
    } else {
      dispatch({ type: "openPanel" });
    }
  }

  function onPointerUp() {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d) return;
    if (d.moved) {
      if (petPosition) save(petPosition);
      return;
    }
    toggleCompanion();
  }

  const label = state.sleeping
    ? "Sundew is asleep during the exam"
    : state.panelOpen
      ? "Close the Sundew companion"
      : state.ask
        ? "Open AI Tutor and dictionary"
        : "Open the Sundew companion (⌘K)";

  return (
    <div data-companion-ui>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={state.panelOpen}
        disabled={state.sleeping}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleCompanion();
          }
        }}
        style={{ left: petPosition.x, top: petPosition.y, width: size, height: size, touchAction: "none" }}
        className={[
          // Above the panel, lookup bubble and conjugation window on desktop, so it can always be grabbed.
          // On phones the panel is a bottom sheet and covers it on purpose.
          "fixed z-50 select-none rounded-full p-0.5 transition-transform duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:z-[62]",
          state.sleeping
            ? "cursor-default opacity-55 grayscale"
            : dragging
              ? "cursor-grabbing scale-105"
              : "cursor-grab hover:scale-[1.06] active:scale-95",
        ].join(" ")}
      >
        {/* It walks toward the middle of the screen, so it never leaves the window. */}
        <PetSprite mood={mood} facing={mood === "walk" ? inward : facing} />
      </button>
      {bubble && (
        <div
          key={bubble}
          aria-hidden="true"
          lang="fr"
          style={{ left: petPosition.x, top: petPosition.y, width: size }}
          className="pointer-events-none fixed z-50 md:z-[62]"
        >
          <span
            className={cn(
              "pet-say absolute top-0 whitespace-nowrap rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-primary shadow-2xs",
              inward === "left" ? "right-full mr-1" : "left-full ml-1",
            )}
          >
            {bubble}
          </span>
        </div>
      )}
      {!state.sleeping && (state.panelOpen || state.ask) && <CompanionPanel petPosition={petPosition} open={state.panelOpen} />}
    </div>
  );
}
