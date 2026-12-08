# Hover to highlight, click to select a word — design

Approved 2026-12-08. A small change.

## Intent

Selecting a word to look it up takes a drag or a double-click before the toolbar appears.
Make it one gesture: with a mouse, the word under the pointer is highlighted, and a single
click selects it and opens the existing toolbar (Look up · Add to notebook · marks · Pronounce).
Everything after the toolbar stays as it is.

## Goals / non-goals

- Goal: hover highlights one word; click opens the toolbar for it.
- Non-goal: looking words up on hover, a hover tooltip, or any server change. No AI cost.
- Non-goal: phones. Touch keeps long-press selection (no hover; taps would misfire while reading).
- Anti-goal: breaking answer clicks, drag-selection of phrases, double-click, keyboard selection.

## Approaches

1. **Chosen — find the word at the pointer.** On `mousemove` inside `[data-dict-source]`, read the
   caret position under the pointer (`caretPositionFromPoint`, falling back to
   `caretRangeFromPoint`), find the word around it in that text node with
   `Intl.Segmenter("fr", { granularity: "word" })`, and paint it with the CSS Custom Highlight API
   (`CSS.highlights`, styled by `::highlight(dict-hover)`). A plain click sets the native selection
   to that word, so the existing selection → toolbar path runs unchanged. No DOM changes.
2. Rejected — wrap every word in a `<span>` at render time: touches all five pages and the Markdown
   renderer, and fights the existing selection logic.

## Behaviour

- Active only with a mouse (`pointerType === "mouse"`), while the pet is awake (not in a running exam).
- Never inside `[data-companion-ui]`, `[lang="en"]`, or interactive elements (`button`, `a`, `input`,
  `textarea`, `select`, `label`, `summary`, `[contenteditable]`, `[role="button"]`) — except a button marked
  `aria-disabled="true"`, so answered TCF options can be clicked to look a word up.
- A word is what `selectionToWord` accepts (letters, 2+ characters). Elided prefixes are dropped:
  `L’homme` → `homme`, `qu’il` → `il`; hovering the prefix itself highlights nothing. Hyphens split
  (`peut-être` → `peut` / `être`), like a browser double-click; phrases still need a drag.
- A plain click is one where the pointer moved at most 4 px between press and release (not a
  double-click or Shift+click). It selects the word under it, even if an older selection is still
  open (a click on a button does not clear one). A drag keeps today's behaviour; a plain click
  elsewhere clears as before.
- Browsers without `CSS.highlights` get no highlight; click-to-select still works.

## Builder's calls

- Highlight colour: `--accent-soft-strong` (the same as `::selection`), so hover and selection read
  as one family. The `::highlight(dict-hover)` rule is injected from `hover-word.ts`, not written in
  `globals.css`: the CSS build (lightningcss) drops `::highlight()` as an unknown pseudo-element.
- `cursor: pointer` is not added; the highlight is the hint.
