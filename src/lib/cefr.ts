export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

/** Coarse NCLC/CLB → CEFR display mapping (TCF Canada context). */
export const CLB_TO_CEFR: Record<number, CefrLevel> = {
  4: "B1", 5: "B1", 6: "B2", 7: "B2", 8: "C1", 9: "C1", 10: "C2",
};

/** Cobalt level scale matching --level-a1..c2 so CEFR chips never compete with green/amber/red status badges. */
export const CEFR_CHIP_CLASSES: Record<CefrLevel, string> = {
  A1: "bg-level-a1 text-level-a1-ink ring-transparent",
  A2: "bg-level-a2 text-level-a2-ink ring-transparent",
  B1: "bg-level-b1 text-level-b1-ink ring-transparent",
  B2: "bg-level-b2 text-level-b2-ink ring-transparent",
  C1: "bg-level-c1 text-level-c1-ink ring-transparent",
  C2: "bg-level-c2 text-level-c2-ink ring-transparent",
};

/** Fallback heuristic used when the LLM estimator is unavailable. */
export function naiveLevelEstimate(text: string): CefrLevel {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "B1";
  const avgWordLen =
    words.reduce((sum, w) => sum + w.length, 0) / words.length;
  // Crude buckets — good enough until S2 adds a real estimator.
  if (avgWordLen < 4.2) return "A2";
  if (avgWordLen < 4.8) return "B1";
  if (avgWordLen < 5.4) return "B2";
  return "C1";
}

export function countWords(text: string): number {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}
