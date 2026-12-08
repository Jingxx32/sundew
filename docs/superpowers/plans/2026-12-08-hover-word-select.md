# Hover-to-highlight, click-to-select Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With a mouse, the French word under the pointer is highlighted, and a plain click selects it so the existing toolbar opens.

**Architecture:** A pure `wordAt` finds word boundaries in a string; a small DOM module turns a pointer position into a word `Range`; `CompanionProvider` paints that range with the CSS Custom Highlight API on hover and turns it into the native selection on click, so the existing selection → toolbar path runs unchanged.

**Tech Stack:** Next.js client component, `Intl.Segmenter`, `document.caretPositionFromPoint` / `caretRangeFromPoint`, `CSS.highlights`, `node:test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-08-hover-word-select-design.md`

## Global Constraints

- Mouse only (`pointerType === "mouse"`); touch behaviour unchanged.
- Off while `state.sleeping` (running exam).
- No server or schema change; no AI call.
- Highlight name `dict-hover`; style `::highlight(dict-hover) { background-color: var(--accent-soft-strong); }`, injected as a `<style>` from `hover-word.ts` (lightningcss drops `::highlight()` from `globals.css`).
- No UI tests (user preference); only the pure helper gets unit tests.

## Review Focus

- A click that ends a drag must keep the dragged phrase, not collapse to one word — `onMouseUp` acts only when the pointer moved ≤ 4 px since `pointerdown`.
- A click on an unanswered TCF option must still choose the answer and open no toolbar — interactive elements are excluded unless `aria-disabled="true"`.
- Pointer in a margin or past a line end must highlight nothing — the character rect must contain the point.
- English translation text (`[lang="en"]`) and companion UI must never highlight.
- Elided prefixes: hovering `L’` in `L’homme` highlights nothing; hovering `homme` highlights `homme` — covered by `wordAt` tests.

---

### Task 1: `wordAt` pure helper

**Files:**
- Modify: `src/components/dictionary/selection.ts`
- Test: `src/components/dictionary/selection.test.ts`

**Interfaces:**
- Produces: `wordAt(text: string, index: number): { start: number; end: number } | null` — `index` is the character under the pointer; the result is the word's span in `text`, elided prefix dropped, or null when the span is not something `selectionToWord` accepts unchanged.

- [ ] **Step 1: Write the failing test** `wordAt finds the word under a character` in `selection.test.ts`, with a local `at = (s, i) => { const r = wordAt(s, i); return r && s.slice(r.start, r.end); }`:
  - `at("L’homme qu’il a vu", 3)` → `"homme"`; `at("L’homme qu’il a vu", 0)` → `null` (the elided `L’`)
  - `at("L’homme qu’il a vu", 11)` → `"il"`; `at("c'est vrai", 3)` → `"est"`
  - `at("aujourd’hui", 2)` → `"aujourd’hui"` (not an elision)
  - `at("peut-être", 1)` → `"peut"`; `at("peut-être", 6)` → `"être"`
  - `at("Il y a 25 %", 2)` → `null` (space); `at("Il y a 25 %", 7)` → `null` (number); `at("Il y a", 3)` → `null` (one letter)
  - `at("« Bonjour »", 4)` → `"Bonjour"`
- [ ] **Step 2:** `npx tsx --test src/components/dictionary/selection.test.ts` → FAIL (`wordAt` not exported).
- [ ] **Step 3: Implement `wordAt`.** Segment a window of `text` (±64 characters around `index`) with a module-level `new Intl.Segmenter("fr", { granularity: "word" })`; take the `isWordLike` segment containing `index`. If it starts with an elision (`/^(?:jusqu|lorsqu|puisqu|quoiqu|qu|l|d|j|n|s|c|m|t)['’]/i`), drop that prefix and return null when `index` falls inside it. Return the span only if `selectionToWord(word) === word`.
- [ ] **Step 4:** same command → PASS.

### Task 2: Hover highlight and click-to-select

**Files:**
- Create: `src/components/dictionary/hover-word.ts` (client DOM helper)
- Modify: `src/components/companion/companion-provider.tsx` (selection effect)

**Interfaces:**
- Consumes: `wordAt` from Task 1.
- Produces: `wordRangeAtPoint(x: number, y: number): Range | null`; `showHoverWord(range: Range | null): void` (sets or deletes `CSS.highlights` entry `dict-hover`; no-op without `CSS.highlights`).

- [ ] **Step 1: `wordRangeAtPoint`.** Caret from `document.caretPositionFromPoint` (`offsetNode`/`offset`), falling back to `document.caretRangeFromPoint` (`startContainer`/`startOffset`). Require a text node whose parent element is inside `[data-dict-source]`, not inside `[data-companion-ui]`, not inside a `[lang="en"]` that the scope contains, and not inside `button, a, input, textarea, select, label, summary, [contenteditable], [role="button"]` unless that element has `aria-disabled="true"`. The character under the pointer is `offset` or `offset - 1`, whichever one-character range's `getBoundingClientRect()` contains `(x, y)`; none → null. Then `wordAt(node.data, char)` → `Range` over that span.
- [ ] **Step 2: Wire the provider** inside the existing selection `useEffect` (which already returns early on `state.sleeping` and re-runs on it):
  - `pointermove` (passive), mouse only: when `e.buttons !== 0` clear; else, once per animation frame, `showHoverWord(wordRangeAtPoint(x, y))`. Skip the repaint when the new range equals the current one (`compareBoundaryPoints`).
  - `pointerdown`: remember `e.pointerType`.
  - `onMouseUp`: before `readSelection()`, if the last pointer was a mouse, `e.button === 0`, `e.detail === 1`, no Shift, and the pointer moved ≤ 4 px since `pointerdown` (a button click does not clear an older selection, so `isCollapsed` is not enough), take `wordRangeAtPoint(e.clientX, e.clientY)` and, if any, make it the selection (`removeAllRanges` + `addRange`).
  - `scroll` (capture, passive) and effect cleanup: `showHoverWord(null)`.
- [ ] **Step 3: Style.** `showHoverWord` injects the `::highlight(dict-hover)` rule once (`<style id="dict-hover">`).
- [ ] **Step 4: Checks.** `npx tsc --noEmit && npm run lint && npm test` → all pass.
- [ ] **Step 5: Browser run** on the dev server (:3000): a TCF drill question and a reader document. Hover → one word highlighted; click → toolbar for that word; drag a phrase → phrase kept; click an unanswered option → answer chosen, no toolbar; after answering, click a word in an option → toolbar; English translation → nothing.
