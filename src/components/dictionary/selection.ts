/** Where selected French text came from, and what a learner may do with it. Pure. */
import type { MarkKind } from "@/lib/actions/dictionary";

/** What a mark listener hears: a mark, or "unsave" when an Add to notebook was undone. */
export type MarkEvent = MarkKind | "unsave";
import type { LookupSource } from "@/lib/vocabulary/types";

export type DictSourceAttr = { source: LookupSource | null; skill: "listening" | "reading" | null };

/** Reads `data-dict-source` ("tcf:<id>" | "reading:<id>" | anything else) and `data-dict-skill`. */
export function parseDictSource(source: string | null, skill: string | null): DictSourceAttr {
  const s = skill === "listening" || skill === "reading" ? skill : null;
  const [kind, id] = (source ?? "").split(/:(.+)/);
  if (kind === "tcf" && id) return { source: { type: "tcf", tcfQuestionId: id }, skill: s };
  if (kind === "reading" && id) return { source: { type: "reading", documentId: id }, skill: s };
  return { source: null, skill: s };
}

/** A word or short expression worth looking up, or null for sentences, numbers and stray letters. */
export function selectionToWord(raw: string): string | null {
  // A drag often catches a comma, full stop or guillemet: trim anything around the letters.
  const text = raw.normalize("NFC").replace(/\s+/g, " ").trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  if (text.length < 2 || text.length > 40) return null;
  if (text.split(" ").length > 4) return null;
  if (!/\p{L}/u.test(text)) return null;
  return text;
}

const WORDS = new Intl.Segmenter("fr", { granularity: "word" });
const ELIDED = /^(?:jusqu|lorsqu|puisqu|quoiqu|qu|l|d|j|n|s|c|m|t)['’]/i;
const WINDOW = 64;

/**
 * The word around the character at `index` (the one under the pointer), elided prefix dropped
 * ("L’homme" → "homme"; the "L’" itself is no word), or null for anything `selectionToWord` would
 * not keep as it is: spaces, numbers, single letters.
 */
export function wordAt(text: string, index: number): { start: number; end: number } | null {
  // Segment only a window around the pointer: a reading paragraph can run to thousands of characters.
  const from = Math.max(0, index - WINDOW);
  const hit = WORDS.segment(text.slice(from, index + WINDOW)).containing(index - from);
  if (!hit?.isWordLike) return null;
  let start = from + hit.index;
  const end = start + hit.segment.length;
  const elided = ELIDED.exec(hit.segment)?.[0].length ?? 0;
  if (elided > 0 && elided < hit.segment.length) {
    if (index < start + elided) return null;
    start += elided;
  }
  const word = text.slice(start, end);
  return selectionToWord(word) === word ? { start, end } : null;
}

export const MARK_LABELS: Record<MarkKind, string> = {
  listening: "Misheard",
  recognition: "Unknown",
  production: "To reuse",
  save: "Add to notebook",
};

/**
 * The Mark options, primary first. Add to notebook leads everywhere; TCF text adds its gap marks
 * after it. There is no separate Unknown mark: Add to notebook already opens the recognition gap.
 * With the notebook locked (guests), Add to notebook is dropped beside other marks, but a lone
 * one stays so the members-only note shows.
 */
export function markChoices(attr: DictSourceAttr, opts: { notebookLocked?: boolean } = {}): MarkKind[] {
  if (!attr.source || attr.source.type === "reading") return ["save"];
  const gaps: MarkKind[] = attr.skill === "listening" ? ["listening", "production"] : ["production"];
  return opts.notebookLocked ? gaps : ["save", ...gaps];
}

/** The surface a mark records: the selected word, or the entry's lemma for a typed look-up (which may be English). */
export function saveSurface(word: string, entryLemma: string, source: LookupSource | null): string {
  return source ? word : entryLemma;
}

const MARGIN = 16;
const GAP = 8;

/**
 * Top-left corner for a floating box near a selection: centred under it, above it when
 * there is no room below, always at least 16 px inside the viewport.
 */
export function placeNear(
  rect: { left: number; top: number; bottom: number; width: number },
  box: { w: number; h: number },
  viewport: { w: number; h: number },
): { x: number; y: number } {
  const centre = rect.left + rect.width / 2;
  const x = Math.min(Math.max(centre - box.w / 2, MARGIN), viewport.w - box.w - MARGIN);
  const below = rect.bottom + GAP;
  const y = below + box.h <= viewport.h - MARGIN ? below : Math.max(rect.top - GAP - box.h, MARGIN);
  return { x: Math.round(x), y: Math.round(y) };
}

/** The entry a toolbar Mark may write without showing the bubble: the top French form match only. */
export function autoMarkTarget<E>(lookup: { entries: E[]; via: "form" | "gloss" | "none" }): E | null {
  return lookup.via === "form" ? (lookup.entries[0] ?? null) : null;
}

import { canUse, type Access } from "@/lib/access/features";

const FRENCH_LETTERS = /[àâäçéèêëîïôöùûüÿœæ]/i;

/**
 * "Create entry" writes a shared AI entry, so it is offered when AI is enabled for a word
 * the dictionary lacks that was selected in French text or carries French letters.
 */
export function canOfferCreate(o: { access: string; via: "form" | "gloss" | "none"; fromText: boolean; word: string }): boolean {
  if (canUse(o.access as Access, "ai") !== true || o.via !== "none") return false;
  return o.fromText || FRENCH_LETTERS.test(o.word);
}
