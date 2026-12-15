/**
 * The near-duplicate rule the bank is deduplicated with: word trigrams, compared by
 * containment (shared / smaller set), because one copy of a prompt often has a sentence
 * more or less than another.
 */
export const MATCH_THRESHOLD = 0.6;

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function shingles(text: string): Set<string> {
  const words = normalize(text).split(" ");
  const out = new Set<string>();
  for (let i = 0; i + 2 < words.length; i++) out.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  if (words.length < 3) out.add(words.join(" "));
  return out;
}

export function containment(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  if (small.size < 5) return [...small].join() === [...large].join() ? 1 : 0;
  let shared = 0;
  for (const s of small) if (large.has(s)) shared++;
  return shared / small.size;
}

/** Shared / union: 1 only for the same text. Breaks ties when one prompt contains another. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const s of a) if (b.has(s)) shared++;
  return shared / (a.size + b.size - shared || 1);
}
