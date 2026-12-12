/** The French word under a pointer or tap, as a DOM Range, and its visual highlights. Client only. */
import { parseDictSource, wordAt, type DictSourceAttr } from "./selection";

const HOVER_HIGHLIGHT = "dict-hover";
const PICKED_HIGHLIGHT = "dict-picked";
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

function charContains(node: Text, index: number, x: number, y: number, slop: number): boolean {
  if (index < 0 || index >= node.data.length) return false;
  const range = document.createRange();
  range.setStart(node, index);
  range.setEnd(node, index + 1);
  const r = range.getBoundingClientRect();
  return x >= r.left - slop && x <= r.right + slop && y >= r.top - slop && y <= r.bottom + slop;
}

/**
 * The pickable word whose letters are under (x, y), or null over margins, spaces, buttons and English.
 * Touch taps pass a small `slop` so a finger near a short word's edge still hits it reliably.
 */
export function wordRangeAtPoint(x: number, y: number, slop = 0): Range | null {
  const caret = caretAt(x, y);
  if (!caret || caret.node.nodeType !== Node.TEXT_NODE) return null;
  const node = caret.node as Text;
  if (!node.parentElement || !pickable(node.parentElement)) return null;
  // The caret sits between characters: the one under the pointer is just after it or just before.
  const index = charContains(node, caret.offset, x, y, slop)
    ? caret.offset
    : charContains(node, caret.offset - 1, x, y, slop)
      ? caret.offset - 1
      : -1;
  if (index < 0) return null;
  const span = wordAt(node.data, index);
  if (!span) return null;
  const range = document.createRange();
  range.setStart(node, span.start);
  range.setEnd(node, span.end);
  return range;
}

/** Reads the word, surrounding sentence, source attributes and bounding rect for a pickable Range. */
export function rangeToSelectionContext(
  range: Range,
): { word: string; sentence: string; attr: DictSourceAttr; rect: DOMRect } | null {
  const container = range.startContainer;
  const element = container.nodeType === Node.TEXT_NODE ? container.parentElement : (container as Element);
  const scope = element?.closest<HTMLElement>("[data-dict-source]");
  if (!scope) return null;
  const word = range.toString().normalize("NFC").trim();
  if (!word) return null;
  const block = element?.closest("p, li, td, [data-selectable]") ?? scope;
  return {
    word,
    sentence: (block.textContent ?? word).normalize("NFC").trim(),
    attr: parseDictSource(scope.dataset.dictSource ?? null, scope.dataset.dictSkill ?? null),
    rect: range.getBoundingClientRect(),
  };
}

// Injected here, not in globals.css: the CSS build (lightningcss) drops `::highlight()` as unknown.
function ensureStyle() {
  if (document.getElementById(HOVER_HIGHLIGHT)) return;
  const style = document.createElement("style");
  style.id = HOVER_HIGHLIGHT;
  style.textContent = [
    // Hover is a quiet hint (tint + hairline underline); the picked word gets the marker below.
    `::highlight(${HOVER_HIGHLIGHT}) { background-color: var(--accent-soft); text-decoration: underline 1.5px color-mix(in srgb, var(--accent) 45%, transparent); }`,
    `::highlight(${PICKED_HIGHLIGHT}) { color: var(--accent); }`,
  ].join("\n");
  document.head.append(style);
}

/** Paints (or clears) the hover highlight; browsers without the Highlight API simply show none. */
export function showHoverWord(range: Range | null) {
  if (typeof CSS === "undefined" || !CSS.highlights) return;
  if (!range) return void CSS.highlights.delete(HOVER_HIGHLIGHT);
  ensureStyle();
  CSS.highlights.set(HOVER_HIGHLIGHT, new Highlight(range));
}

// The picked word's marker: a rounded, softly glowing pill drawn over each line box of the range.
// `::highlight()` cannot round corners or pad, so the pill is a fixed overlay blended with
// `multiply` (the text shows through); the Highlight API only tints the letters.
let marker: HTMLDivElement | null = null;
let markedRange: Range | null = null;
let markerFrame = 0;
const MARK_PAD_X = 3;
const MARK_PAD_Y = 1;

function lineRects(range: Range): DOMRect[] {
  const rects: DOMRect[] = [];
  for (const r of range.getClientRects()) {
    if (r.width < 1 || r.height < 1) continue;
    // Element boxes in a multi-node range repeat the text boxes they contain.
    if (rects.some((o) => r.left >= o.left - 0.5 && r.right <= o.right + 0.5 && r.top >= o.top - 0.5 && r.bottom <= o.bottom + 0.5)) continue;
    rects.push(r);
  }
  return rects;
}

function drawMarker() {
  if (!marker || !markedRange) return;
  const rects = lineRects(markedRange);
  // Rebuild only when the line count changes, so scrolling does not replay the pop-in.
  if (marker.childElementCount !== rects.length) {
    marker.replaceChildren(
      ...rects.map(() => {
        const piece = document.createElement("span");
        piece.className = "dict-mark";
        return piece;
      }),
    );
  }
  const start = markedRange.startContainer;
  const owner = start.nodeType === Node.TEXT_NODE ? start.parentElement : (start as Element);
  rects.forEach((r, i) => {
    const s = (marker!.children[i] as HTMLElement).style;
    // The overlay sits above the page, so it would paint over a sticky header or a sheet's dim
    // backdrop; a line whose middle is covered by something else is hidden instead.
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const visible = Boolean(hit && owner && (owner.contains(hit) || hit.contains(owner)));
    s.visibility = visible ? "" : "hidden";
    s.left = `${r.left - MARK_PAD_X}px`;
    s.top = `${r.top - MARK_PAD_Y}px`;
    s.width = `${r.width + MARK_PAD_X * 2}px`;
    s.height = `${r.height + MARK_PAD_Y * 2}px`;
  });
}

function scheduleMarker() {
  cancelAnimationFrame(markerFrame);
  markerFrame = requestAnimationFrame(drawMarker);
}

/** Re-checks the marker after overlays (toolbar, sheet, backdrop) open or close. */
export const refreshPickedWord = scheduleMarker;

function clearMarker() {
  cancelAnimationFrame(markerFrame);
  marker?.remove();
  marker = null;
  markedRange = null;
  delete document.documentElement.dataset.wordPicked;
  document.removeEventListener("scroll", scheduleMarker, { capture: true });
  window.removeEventListener("resize", scheduleMarker);
}

/**
 * Marks (or clears) the picked word: a pill overlay plus accent letters. Used for touch taps
 * (which never touch the native selection) and for mouse picks, where the native selection's
 * own paint is hidden through `html[data-word-picked]` so only the marker shows.
 */
export function showPickedWord(range: Range | null) {
  if (!range) {
    clearMarker();
    if (typeof CSS !== "undefined" && CSS.highlights) CSS.highlights.delete(PICKED_HIGHLIGHT);
    return;
  }
  const same = sameRange(range, markedRange);
  markedRange = range;
  if (!marker) {
    marker = document.createElement("div");
    marker.setAttribute("aria-hidden", "true");
    marker.className = "dict-mark-layer";
    document.body.append(marker);
    document.addEventListener("scroll", scheduleMarker, { capture: true, passive: true });
    window.addEventListener("resize", scheduleMarker, { passive: true });
  } else if (!same) {
    marker.replaceChildren(); // a new word pops in afresh
  }
  document.documentElement.dataset.wordPicked = "";
  drawMarker();
  // A sheet or backdrop opened by this pick mounts after it; re-check once it has painted.
  setTimeout(scheduleMarker, 50);
  if (typeof CSS === "undefined" || !CSS.highlights) return;
  ensureStyle();
  CSS.highlights.set(PICKED_HIGHLIGHT, new Highlight(range));
}

export function sameRange(a: Range | null, b: Range | null): boolean {
  if (!a || !b) return a === b;
  return a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endOffset === b.endOffset;
}
