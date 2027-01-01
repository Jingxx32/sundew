/** NCLC level for a TCF Canada writing or speaking score (0–20, same table); null below NCLC 4. */
export function nclcForScore(score: number): number | null {
  if (!Number.isInteger(score) || score < 0 || score > 20) throw new RangeError(`Score must be an integer 0–20, got ${score}`);
  if (score >= 16) return 10;
  if (score >= 14) return 9;
  if (score >= 12) return 8;
  if (score >= 10) return 7;
  if (score >= 7) return 6;
  if (score === 6) return 5;
  if (score >= 4) return 4;
  return null;
}
