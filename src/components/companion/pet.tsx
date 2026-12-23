"use client";

import { useEffect, useRef, useState } from "react";
import { CompanionPanel } from "./companion-panel";
import { useCompanion } from "./companion-provider";
import { PetSprite } from "./pet-sprite";
import { clampPosition, facingInward, petSize } from "./state";

const STORAGE_KEY = "sundew.pet.position";
const EDGE = 24;
/** Below lg the TCF pages have a fixed Previous/Next bar at the bottom. */
const MOBILE_NAV_CLEARANCE = 76;
const DRAG_THRESHOLD = 4;
const WALK_MS = 6000;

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

  useEffect(() => {
    if (state.mood !== "walk") return;
    const t = setTimeout(() => dispatch({ type: "settle" }), WALK_MS);
    return () => clearTimeout(t);
  }, [state.mood, dispatch]);

  if (!petPosition) return null;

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
        <PetSprite mood={state.mood} facing={state.mood === "walk" ? facingInward(petPosition.x, window.innerWidth) : facing} />
      </button>
      {!state.sleeping && (state.panelOpen || state.ask) && <CompanionPanel petPosition={petPosition} open={state.panelOpen} />}
    </div>
  );
}
