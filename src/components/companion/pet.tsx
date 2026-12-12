"use client";

import { useEffect, useRef, useState } from "react";
import { CompanionPanel } from "./companion-panel";
import { useCompanion } from "./companion-provider";
import { PetSprite } from "./pet-sprite";
import { clampPosition, PET_SIZE } from "./state";

const STORAGE_KEY = "sundew.pet.position";
const EDGE = 24;
/** On phones the TCF pages have a fixed Previous/Next bar at the bottom. */
const PHONE_BOTTOM = 88;
const DRAG_THRESHOLD = 4;
const STROLL_MS = 6000;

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

  useEffect(() => {
    const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });
    const bottom = window.innerWidth < 768 ? PHONE_BOTTOM : EDGE;
    const initial = readSaved() ?? { x: window.innerWidth - PET_SIZE - EDGE, y: window.innerHeight - PET_SIZE - bottom };
    setPetPosition(clampPosition(initial, viewport(), PET_SIZE));
    const onResize = () => setPetPosition(clampPosition(readSaved() ?? initial, viewport(), PET_SIZE));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [setPetPosition]);

  useEffect(() => {
    if (state.mood !== "stroll") return;
    const t = setTimeout(() => dispatch({ type: "settle" }), STROLL_MS);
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
    setPetPosition(clampPosition({ x: d.originX + dx, y: d.originY + dy }, { w: window.innerWidth, h: window.innerHeight }, PET_SIZE));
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
        style={{ left: petPosition.x, top: petPosition.y, width: PET_SIZE, height: PET_SIZE, touchAction: "none" }}
        className={[
          // Above the panel, lookup bubble and conjugation window on desktop, so it can always be grabbed.
          // On phones the panel is a bottom sheet and covers it on purpose.
          "fixed z-50 select-none rounded-full p-1 transition-[transform,filter] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:z-[62]",
          state.sleeping
            ? "cursor-default opacity-60 grayscale"
            : dragging
              ? "cursor-grabbing scale-105 drop-shadow-[0_12px_20px_rgba(31,78,216,0.28)]"
              : "cursor-grab drop-shadow-[0_6px_12px_rgba(31,78,216,0.18)] hover:scale-[1.07] hover:drop-shadow-[0_10px_18px_rgba(31,78,216,0.26)] active:scale-95",
        ].join(" ")}
      >
        <PetSprite mood={state.mood} facing={facing} />
      </button>
      {!state.sleeping && (state.panelOpen || state.ask) && <CompanionPanel petPosition={petPosition} open={state.panelOpen} />}
    </div>
  );
}
