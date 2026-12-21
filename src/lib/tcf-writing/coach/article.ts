import { countWords } from "@/lib/cefr";
import { UserFacingError } from "@/lib/user-error";
import type { CoachArticleEntry, IdeaMap } from "./schemas";

export type { CoachArticleEntry, CoachSuggestion } from "./schemas";

export const ARTICLE_MAX_ENTRIES = 30;
export const ARTICLE_ENTRY_MAX_CHARS = 600;

/** The one word count for a coached article: the same `countWords` the answer box uses. */
export function articleWords(article: CoachArticleEntry[]): number {
  return countWords(article.map((e) => e.text).join(" "));
}

function cleanText(text: string): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) throw new UserFacingError("COACH_ENTRY_EMPTY");
  if (trimmed.length > ARTICLE_ENTRY_MAX_CHARS) throw new UserFacingError("COACH_ENTRY_TOO_LONG");
  return trimmed;
}

/**
 * Adds an entry after the last entry of its part, or before the first entry of a later part
 * (by `partOrder`, the IdeaMap's part ids); otherwise at the end. Adding a suggestion that is
 * already in the article changes nothing.
 */
export function addArticleEntry(
  article: CoachArticleEntry[],
  entry: Omit<CoachArticleEntry, "id">,
  id: string,
  partOrder: string[] = [],
): CoachArticleEntry[] {
  if (entry.suggestionId && isSuggestionAdded(article, entry.suggestionId)) return article;
  const text = cleanText(entry.text);
  if (article.length >= ARTICLE_MAX_ENTRIES) throw new UserFacingError("COACH_ARTICLE_FULL");
  const added = { ...entry, id, text };

  const rank = entry.partId === null ? -1 : partOrder.indexOf(entry.partId);
  let at = article.length;
  if (rank >= 0) {
    const lastOfPart = article.findLastIndex((e) => e.partId === entry.partId);
    if (lastOfPart >= 0) at = lastOfPart + 1;
    else {
      const firstLater = article.findIndex((e) => e.partId !== null && partOrder.indexOf(e.partId) > rank);
      if (firstLater >= 0) at = firstLater;
    }
  }
  return [...article.slice(0, at), added, ...article.slice(at)];
}

/** Swaps an entry with its neighbour (-1 up, 1 down); at either end nothing changes. */
export function moveArticleEntry(article: CoachArticleEntry[], id: string, direction: -1 | 1): CoachArticleEntry[] {
  const from = article.findIndex((e) => e.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= article.length) return article;
  const next = [...article];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function editArticleEntry(article: CoachArticleEntry[], id: string, text: string): CoachArticleEntry[] {
  const clean = cleanText(text);
  if (!article.some((e) => e.id === id)) throw new Error(`Unknown article entry ${id}`);
  return article.map((e) => (e.id === id ? { ...e, text: clean } : e));
}

export function removeArticleEntry(article: CoachArticleEntry[], id: string): CoachArticleEntry[] {
  return article.filter((e) => e.id !== id);
}

export function isSuggestionAdded(article: CoachArticleEntry[], suggestionId: string): boolean {
  return article.some((e) => e.suggestionId === suggestionId);
}

/** Consecutive entries of one part form a paragraph. */
export function articleParagraphs(
  article: CoachArticleEntry[],
): Array<{ partId: string | null; entries: CoachArticleEntry[] }> {
  const paragraphs: Array<{ partId: string | null; entries: CoachArticleEntry[] }> = [];
  for (const e of article) {
    const last = paragraphs.at(-1);
    if (last && last.partId === e.partId) last.entries.push(e);
    else paragraphs.push({ partId: e.partId, entries: [e] });
  }
  return paragraphs;
}

type LegacyIdeaMap = Omit<IdeaMap, "parts"> & { parts: Array<IdeaMap["parts"][number] & { draft?: string }> };

/**
 * Sessions saved before 2026-12-21 kept the article as `parts[].draft`, written by the AI.
 * The article column now holds it (backfilled), so drafts are dropped wherever an IdeaMap is read.
 */
export function stripLegacyDrafts(ideaMap: unknown): IdeaMap | null {
  if (!ideaMap) return null;
  const map = ideaMap as LegacyIdeaMap;
  return {
    ...map,
    parts: map.parts.map((part) => {
      const { draft: _draft, ...rest } = part;
      void _draft;
      return rest;
    }),
  };
}

export function partsMissingFromArticle(ideaMap: IdeaMap, article: CoachArticleEntry[]): string[] {
  const present = new Set(article.map((e) => e.partId));
  return ideaMap.parts.filter((p) => !present.has(p.id)).map((p) => p.id);
}
