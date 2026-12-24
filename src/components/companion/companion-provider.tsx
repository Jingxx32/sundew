"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { lookupDictionary, markDictionaryWord, undoNotebookSave, type DictionaryLookup, type MarkKind, type NotebookUndo } from "@/lib/actions/dictionary";
import { userErrorMessage } from "@/lib/user-error";
import { ConjugationPanel } from "@/components/dictionary/conjugation-panel";
import { BUBBLE_SIZE, LookupBubble } from "@/components/dictionary/lookup-bubble";
import { speakFrench } from "@/hooks/use-speech";
import { SelectionToolbar } from "@/components/dictionary/selection-toolbar";
import { UndoToast } from "@/components/dictionary/undo-toast";
import { useFeatureLocked } from "@/components/access-context";
import { autoMarkTarget, markChoices, parseDictSource, placeNear, selectionToWord, type DictSourceAttr, type MarkEvent } from "@/components/dictionary/selection";
import { rangeToSelectionContext, refreshPickedWord, sameRange, showHoverWord, showPickedWord, wordRangeAtPoint } from "@/components/dictionary/hover-word";
import { Pet } from "./pet";
import { companionReducer, INITIAL_STATE, REACTION_MS, type AskTarget, type CompanionEvent, type CompanionState, type TutorActivity } from "./state";

type MarkListener = (lemma: string, kind: MarkEvent) => void;
type Selected = { word: string; sentence: string; attr: DictSourceAttr; rect: DOMRect };
type Bubble = { word: string; sentence: string | null; attr: DictSourceAttr; position: { x: number; y: number }; lookup: DictionaryLookup | null; error: string | null };
type Conjugation = { infinitive: string; surface: string; position: { x: number; y: number } };
/** A toolbar save, confirmed where the toolbar was, with Undo. */
type SavedToast = { lemma: string; already: boolean; undo: NotebookUndo; position: { x: number; y: number }; pending: boolean; error: string | null };

const UNDO_TOAST_MS = 6000;

type CompanionContextValue = {
  state: CompanionState;
  dispatch: (e: CompanionEvent) => void;
  /** Where the pet sits, so the panel can open toward the middle of the screen. */
  petPosition: { x: number; y: number } | null;
  setPetPosition: (p: { x: number; y: number }) => void;
  facing: "left" | "right";
  openConjugation: (infinitive: string, surface: string, near: { x: number; y: number }) => void;
  notifyMarked: MarkListener;
  onMarked: (listener: MarkListener) => () => void;
};

const CompanionContext = createContext<CompanionContextValue | null>(null);

const TOOLBAR_SIZE = { w: 320, h: 40 };
const CONJUGATION_WIDTH = 520;
const CONJUGATION_MAX_HEIGHT = 640;
const IDLE_MS = 45_000;
const SELECTION_SETTLE_MS = 450;
const CLICK_SLOP = 4;
const TOUCH_TAP_SLOP = 10;
const TOUCH_TAP_MAX_MS = 450;
const TOUCH_HIT_SLOP = 6;

export function useCompanion(): CompanionContextValue {
  const ctx = useContext(CompanionContext);
  if (!ctx) throw new Error("useCompanion must be used inside CompanionProvider");
  return ctx;
}

/** A page declares its Ask target and whether the pet must sleep (a running exam). */
export function useCompanionPage({ ask = null, sleeping = false, still = false }: { ask?: AskTarget | null; sleeping?: boolean; still?: boolean }) {
  const { dispatch } = useCompanion();
  // Serialised so a fresh object with the same fields does not re-dispatch.
  const askJson = ask ? JSON.stringify(ask) : null;
  useEffect(() => {
    dispatch({ type: "page", ask: askJson ? (JSON.parse(askJson) as AskTarget) : null, sleeping, still });
  }, [dispatch, askJson, sleeping, still]);
  useEffect(() => () => dispatch({ type: "leavePage" }), [dispatch]);
}

/** Reports what a tutor is doing, so the duck acts it out. Stable, so it is safe in effect cleanups. */
export function useTutorActivity(): (activity: TutorActivity) => void {
  const { dispatch } = useCompanion();
  return useCallback((activity) => dispatch({ type: "tutor", activity }), [dispatch]);
}

export function CompanionProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(companionReducer, INITIAL_STATE);
  const notebookLocked = useFeatureLocked("notebook");
  const [petPosition, setPetPosition] = useState<{ x: number; y: number } | null>(null);
  const [facing, setFacing] = useState<"left" | "right">("left");
  const [selected, setSelected] = useState<Selected | null>(null);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [conjugation, setConjugation] = useState<Conjugation | null>(null);
  const [toolbarPending, setToolbarPending] = useState(false);
  const [toast, setToast] = useState<SavedToast | null>(null);
  const listeners = useRef(new Set<MarkListener>());

  useEffect(() => {
    if (!state.reaction) return;
    const timer = setTimeout(() => dispatch({ type: "settle" }), REACTION_MS[state.reaction]);
    return () => clearTimeout(timer);
  }, [state.reaction]);

  const notifyMarked = useCallback<MarkListener>((lemma, kind) => {
    if (kind !== "unsave") dispatch({ type: "react", reaction: "hop" });
    listeners.current.forEach((l) => l(lemma, kind));
  }, []);

  const onMarked = useCallback((listener: MarkListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  // Falling asleep (a running exam) drops anything open. Adjusted during render, React's
  // recommended way to reset state when a value changes.
  const [wasSleeping, setWasSleeping] = useState(state.sleeping);
  if (state.sleeping !== wasSleeping) {
    setWasSleeping(state.sleeping);
    if (state.sleeping) {
      setSelected(null);
      setBubble(null);
      setConjugation(null);
      setToast(null);
    }
  }

  // The panel and the floating look-up (toolbar, bubble, conjugation table) never show
  // together: opening the panel drops the look-up, and picking a word closes the panel.
  const [wasPanelOpen, setWasPanelOpen] = useState(state.panelOpen);
  if (state.panelOpen !== wasPanelOpen) {
    setWasPanelOpen(state.panelOpen);
    if (state.panelOpen) {
      setSelected(null);
      setBubble(null);
      setConjugation(null);
    }
  }
  // The native selection outlives the toolbar; clear it too unless it is inside the companion.
  useEffect(() => {
    if (!state.panelOpen) return;
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    const element = anchor ? (anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as Element)) : null;
    if (selection && !selection.isCollapsed && !element?.closest("[data-companion-ui]")) selection.removeAllRanges();
  }, [state.panelOpen]);

  // Clear the touch-tapped word highlight once both toolbar and bubble are gone.
  useEffect(() => {
    if (!selected && !bubble) showPickedWord(null);
    else refreshPickedWord();
  }, [selected, bubble]);

  // Selecting or tapping French text inside a [data-dict-source] block opens the toolbar.
  useEffect(() => {
    // Reads the native browser selection; mouse users get it on mouseup, drag/long-press and
    // keyboard (Shift+arrows) users through a debounced selectionchange.
    function readSelection() {
      if (state.sleeping) return;
      const selection = window.getSelection();
      const anchor = selection?.anchorNode;
      const element = anchor ? (anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : (anchor as Element)) : null;
      if (element?.closest("[data-companion-ui]")) return;
      const word = selectionToWord(selection?.toString() ?? "");
      const scope = element?.closest<HTMLElement>("[data-dict-source]");
      // English inside a French block (the transcript's English tab) is not looked up.
      const english = element?.closest('[lang="en"]');
      if (!word || !scope || (english && scope.contains(english)) || !selection || selection.rangeCount === 0) {
        setSelected(null);
        return;
      }
      const block = element?.closest("p, li, td, [data-selectable]") ?? scope;
      showPickedWord(selection.getRangeAt(0).cloneRange());
      setSelected({
        word,
        sentence: (block.textContent ?? word).normalize("NFC").trim(),
        attr: parseDictSource(scope.dataset.dictSource ?? null, scope.dataset.dictSkill ?? null),
        rect: selection.getRangeAt(0).getBoundingClientRect(),
      });
      // A press outside already closed the panel; a keyboard selection gets here without one.
      dispatch({ type: "closePanel" });
    }
    // With a mouse, the word under the pointer is highlighted, and a plain click selects it.
    // On touch devices, a plain tap picks the word via our custom highlight without writing to
    // window.getSelection(), avoiding the native iOS/Android Search/Speak/Copy callout.
    let down = { type: "mouse", x: 0, y: 0, time: 0, inCompanion: false };
    let hovered: Range | null = null;
    let frame = 0;
    function hover(range: Range | null) {
      if (sameRange(range, hovered)) return;
      hovered = range;
      showHoverWord(range);
    }
    function onPointerDown(e: PointerEvent) {
      const inCompanion = Boolean((e.target as Element | null)?.closest?.("[data-companion-ui]"));
      down = { type: e.pointerType, x: e.clientX, y: e.clientY, time: Date.now(), inCompanion };
      // A press outside the companion (bubble, conjugation table, toolbar, pet) closes the look-up.
      if (!inCompanion) {
        // Drop the marker so a fresh drag shows its own native selection; a tap or click re-marks.
        showPickedWord(null);
        setBubble(null);
        setConjugation(null);
        setToast((t) => (t?.pending ? t : null));
      }
    }
    function onPointerMove(e: PointerEvent) {
      if (e.pointerType !== "mouse" || state.sleeping) return;
      cancelAnimationFrame(frame);
      // A held button is a drag: the native selection shows what is being picked.
      if (e.buttons !== 0) return hover(null);
      const { clientX, clientY } = e;
      frame = requestAnimationFrame(() => hover(wordRangeAtPoint(clientX, clientY)));
    }
    function onPointerUp(e: PointerEvent) {
      if (e.pointerType !== "touch" || down.inCompanion || state.sleeping) return;
      if ((e.target as Element | null)?.closest?.("[data-companion-ui]")) return;
      const moved = Math.abs(e.clientX - down.x) > TOUCH_TAP_SLOP || Math.abs(e.clientY - down.y) > TOUCH_TAP_SLOP;
      const elapsed = Date.now() - down.time;
      // Ignore scrolls, swipes, or intentional long-press multi-word selections.
      if (moved || elapsed > TOUCH_TAP_MAX_MS) return;
      const nativeSel = window.getSelection();
      if (nativeSel && !nativeSel.isCollapsed) return;

      const range = wordRangeAtPoint(e.clientX, e.clientY, TOUCH_HIT_SLOP);
      if (range) {
        const ctx = rangeToSelectionContext(range);
        if (ctx) {
          showPickedWord(range);
          setSelected(ctx);
          return;
        }
      }
      showPickedWord(null);
      setSelected(null);
    }
    function onScroll() {
      cancelAnimationFrame(frame);
      hover(null);
    }
    function onMouseUp(e: MouseEvent) {
      // Touch taps are already handled in onPointerUp without invoking native selection.
      if (down.type === "touch") return;
      if ((e.target as Element | null)?.closest?.("[data-companion-ui]")) return;
      const selection = window.getSelection();
      // A plain click picks the word under the pointer: not a drag (the pointer moved), a
      // double-click or a Shift+click, which the browser already turns into a selection.
      const moved = Math.abs(e.clientX - down.x) > CLICK_SLOP || Math.abs(e.clientY - down.y) > CLICK_SLOP;
      if (!state.sleeping && selection && down.type === "mouse" && e.button === 0 && e.detail === 1 && !e.shiftKey && !moved) {
        const word = wordRangeAtPoint(e.clientX, e.clientY);
        if (word) {
          selection.removeAllRanges();
          selection.addRange(word);
        }
      }
      readSelection();
    }
    let selectionTimer: ReturnType<typeof setTimeout> | undefined;
    function onSelectionChange() {
      // If the user hasn't made a non-empty native selection, don't wipe out a touch-tapped word.
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(readSelection, SELECTION_SETTLE_MS);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setConjugation((current) => {
          if (current) return null;
          setSelected(null);
          setBubble(null);
          setToast((t) => (t?.pending ? t : null));
          return null;
        });
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !state.sleeping) {
        e.preventDefault();
        dispatch({ type: "openPanel", tab: "dictionary" });
      }
    }
    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(selectionTimer);
      cancelAnimationFrame(frame);
      showHoverWord(null);
      showPickedWord(null);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [state.sleeping]);

  // Idle for a while (no input, no audio playing, panel closed): a sip or a short walk.
  useEffect(() => {
    let timer = setTimeout(tick, IDLE_MS);
    function tick() {
      const playing = [...document.querySelectorAll("audio")].some((a) => !a.paused);
      if (!playing) dispatch({ type: "idleTimeout" });
      timer = setTimeout(tick, IDLE_MS);
    }
    function reset() {
      clearTimeout(timer);
      timer = setTimeout(tick, IDLE_MS);
    }
    window.addEventListener("pointermove", reset, { passive: true });
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", reset);
      window.removeEventListener("keydown", reset);
    };
  }, []);

  const lookUp = useCallback(
    (word: string, sentence: string | null, attr: DictSourceAttr, rect: { left: number; top: number; bottom: number; width: number }) => {
      const position = placeNear(rect, BUBBLE_SIZE, { w: window.innerWidth, h: window.innerHeight });
      setSelected(null);
      setConjugation(null);
      setBubble({ word, sentence, attr, position, lookup: null, error: null });
      if (petPosition) setFacing(rect.left < petPosition.x ? "left" : "right");
      dispatch({ type: "react", reaction: "look" });
      lookupDictionary(word)
        .then((lookup) => setBubble((b) => (b && b.word === word ? { ...b, lookup } : b)))
        .catch((err) => setBubble((b) => (b && b.word === word ? { ...b, error: userErrorMessage(err, "Couldn't look this word up. Try again.") } : b)));
    },
    [petPosition],
  );

  async function markFromToolbar(kind: MarkKind) {
    if (!selected || (!selected.attr.source && kind !== "save")) return;
    const s = selected;
    setToolbarPending(true);
    try {
      const lookup = await lookupDictionary(s.word);
      // Only a French form match is marked blind; anything else opens the bubble to choose.
      const top = autoMarkTarget(lookup);
      if (!top) {
        lookUp(s.word, s.sentence, s.attr, s.rect);
        return;
      }
      const { lemma, notebook, undo } = await markDictionaryWord({ entryId: top.id, surface: s.word, sentenceContext: s.sentence, source: s.attr.source, kind });
      notifyMarked(lemma, kind);
      if (undo) setToast({ lemma, already: notebook === "already", undo, position: placeNear(s.rect, TOOLBAR_SIZE, { w: window.innerWidth, h: window.innerHeight }), pending: false, error: null });
      setSelected(null);
    } catch {
      lookUp(s.word, s.sentence, s.attr, s.rect);
    } finally {
      setToolbarPending(false);
    }
  }

  async function undoToastSave() {
    if (!toast || toast.pending) return;
    const { lemma, undo } = toast;
    setToast({ ...toast, pending: true, error: null });
    try {
      await undoNotebookSave(undo);
      setToast(null);
      notifyMarked(lemma, "unsave");
    } catch (err) {
      setToast((t) => (t ? { ...t, pending: false, error: userErrorMessage(err, "Couldn't undo. Try again.") } : t));
    }
  }

  // The confirmation fades after a few seconds; an error stays until dismissed.
  useEffect(() => {
    if (!toast || toast.pending || toast.error) return;
    const timer = setTimeout(() => setToast(null), UNDO_TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const openConjugation = useCallback((infinitive: string, surface: string, near: { x: number; y: number }) => {
    const x = Math.max(
      16,
      near.x - CONJUGATION_WIDTH - 12 >= 16
        ? near.x - CONJUGATION_WIDTH - 12
        : Math.min(near.x + BUBBLE_SIZE.w + 12, window.innerWidth - CONJUGATION_WIDTH - 16),
    );
    const maxHeight = Math.min(CONJUGATION_MAX_HEIGHT, window.innerHeight - 32);
    setConjugation({ infinitive, surface, position: { x, y: Math.max(16, Math.min(near.y, window.innerHeight - maxHeight - 16)) } });
  }, []);

  const value = useMemo<CompanionContextValue>(
    () => ({ state, dispatch, petPosition, setPetPosition, facing, openConjugation, notifyMarked, onMarked }),
    [state, petPosition, facing, openConjugation, notifyMarked, onMarked],
  );

  return (
    <CompanionContext.Provider value={value}>
      {children}
      {selected && !state.sleeping && (
        <SelectionToolbar
          key={`${selected.word}@${Math.round(selected.rect.left)},${Math.round(selected.rect.top)}`}
          word={selected.word}
          position={placeNear(selected.rect, TOOLBAR_SIZE, { w: window.innerWidth, h: window.innerHeight })}
          choices={markChoices(selected.attr, { notebookLocked }).filter((kind) => kind !== "save" || !notebookLocked)}
          pending={toolbarPending}
          onLookUp={() => lookUp(selected.word, selected.sentence, selected.attr, selected.rect)}
          onMark={markFromToolbar}
          onPronounce={() => speakFrench(selected.word)}
          onClose={() => setSelected(null)}
        />
      )}
      {toast && !state.sleeping && (
        <UndoToast position={toast.position} lemma={toast.lemma} already={toast.already} pending={toast.pending} error={toast.error} onUndo={undoToastSave} />
      )}
      {bubble && !state.sleeping && (
        <LookupBubble
          {...bubble}
          onClose={() => setBubble(null)}
          onLookup={(w) => lookUp(w, null, { source: null, skill: null }, { left: bubble.position.x + BUBBLE_SIZE.w / 2, top: bubble.position.y - 8, bottom: bubble.position.y - 8, width: 0 })}
          onConjugate={(infinitive, surface) => openConjugation(infinitive, surface, bubble.position)}
          onMarked={notifyMarked}
          onCreated={(lookup) => setBubble((b) => (b ? { ...b, lookup } : b))}
        />
      )}
      {conjugation && !state.sleeping && (
        <>
          <div
            aria-hidden="true"
            data-companion-ui
            onClick={() => setConjugation(null)}
            className="fixed inset-0 z-[60] bg-foreground/25 backdrop-blur-[1px] sm:hidden"
          />
          <div
            data-companion-ui
            style={{ "--x": `${conjugation.position.x}px`, "--y": `${conjugation.position.y}px` } as CSSProperties}
            className="fixed inset-x-0 bottom-0 z-[61] sm:inset-auto sm:left-[var(--x)] sm:top-[var(--y)]"
          >
            <ConjugationPanel infinitive={conjugation.infinitive} surface={conjugation.surface} onClose={() => setConjugation(null)} />
          </div>
        </>
      )}
      <Pet />
    </CompanionContext.Provider>
  );
}
