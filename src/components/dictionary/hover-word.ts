/** The French word under the mouse pointer, as a DOM Range, and its hover highlight. Client only. */
import { wordAt } from "./selection";

const HIGHLIGHT = "dict-hover";
// A click on these does something else (choosing an answer, following a link); a disabled
// button (an answered TCF option) does nothing, so its words may still be picked.
const INTERACTIVE = 'button, a, input, textarea, select, label, summary, [contenteditable], [role="button"]';

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  const r = document.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

function pickable(element: Element): boolean {
  const scope = element.closest("[data-dict-source]");
  if (!scope || element.closest("[data-companion-ui]")) return false;
  // English inside a French block (the transcript's English tab) is not looked up.
  const english = element.closest('[lang="en"]');
  if (english && scope.contains(english)) return false;
  const interactive = element.closest(INTERACTIVE);
  return !interactive || interactive.getAttribute("aria-disabled") === "true";
}

function charContains(node: Text, index: number, x: number, y: number): boolean {
  if (index < 0 || index >= node.data.length) return false;
  const range = document.createRange();
  range.setStart(node, index);
  range.setEnd(node, index + 1);
  const r = range.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** The pickable word whose letters are under (x, y), or null over margins, spaces, buttons and English. */
export function wordRangeAtPoint(x: number, y: number): Range | null {
  const caret = caretAt(x, y);
  if (!caret || caret.node.nodeType !== Node.TEXT_NODE) return null;
  const node = caret.node as Text;
  if (!node.parentElement || !pickable(node.parentElement)) return null;
  // The caret sits between characters: the one under the pointer is just after it or just before.
  const index = charContains(node, caret.offset, x, y) ? caret.offset : charContains(node, caret.offset - 1, x, y) ? caret.offset - 1 : -1;
  if (index < 0) return null;
  const span = wordAt(node.data, index);
  if (!span) return null;
  const range = document.createRange();
  range.setStart(node, span.start);
  range.setEnd(node, span.end);
  return range;
}

// Injected here, not in globals.css: the CSS build (lightningcss) drops `::highlight()` as unknown.
function ensureStyle() {
  if (document.getElementById(HIGHLIGHT)) return;
  const style = document.createElement("style");
  style.id = HIGHLIGHT;
  style.textContent = `::highlight(${HIGHLIGHT}) { background-color: var(--accent-soft-strong); }`;
  document.head.append(style);
}

/** Paints (or clears) the hover highlight; browsers without the Highlight API simply show none. */
export function showHoverWord(range: Range | null) {
  if (typeof CSS === "undefined" || !CSS.highlights) return;
  if (!range) return void CSS.highlights.delete(HIGHLIGHT);
  ensureStyle();
  CSS.highlights.set(HIGHLIGHT, new Highlight(range));
}

export function sameRange(a: Range | null, b: Range | null): boolean {
  if (!a || !b) return a === b;
  return a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endOffset === b.endOffset;
}
