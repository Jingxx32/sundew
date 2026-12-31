/**
 * The model often quotes a whole phrase when one word is wrong: "la collègue avec que je
 * déjeune souvent" for "que". Drop the words that are the same at both ends of the quote and
 * its correction, so the learner sees only what changes. `offset` is how far the start moved.
 */
export function narrowToChange(
  original: string,
  correction: string,
): { original: string; correction: string; offset: number } {
  const before = wordsOf(original);
  const after = wordsOf(correction);
  const shortest = Math.min(before.length, after.length);

  let head = 0;
  while (head < shortest && before[head].text === after[head].text) head++;
  let tail = 0;
  while (tail < shortest - head && before.at(-1 - tail)!.text === after.at(-1 - tail)!.text) tail++;

  // Nothing changed, or nothing in common.
  if (head === before.length && head === after.length) return { original, correction, offset: 0 };
  if (head + tail === 0) return { original, correction, offset: 0 };

  // A word was only added or only removed: keep the word next to it, so both sides have text.
  if (head + tail === shortest) {
    if (tail > 0) tail--;
    else head--;
  }

  const from = before[head].start;
  return {
    original: original.slice(from, before[before.length - 1 - tail].end),
    correction: correction.slice(after[head].start, after[after.length - 1 - tail].end),
    offset: from,
  };
}

function wordsOf(text: string) {
  return Array.from(text.matchAll(/\S+/g), (m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}
