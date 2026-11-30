/**
 * TCF sets are numbered within two groups: the free sets guests may open (shown
 * as G-1, G-2, …) and the member bank (1, 2, …). `test_number` alone is
 * ambiguous; a set is identified by (skill, free, test_number).
 */
export type TcfTestRef = { free: boolean; testNumber: number };

/** "G-1" for a free set, "1" for a member set. Used in the UI, URLs (`?test=`) and locators. */
export function tcfTestLabel(ref: TcfTestRef): string {
  return ref.free ? `G-${ref.testNumber}` : String(ref.testNumber);
}

/** Reads "G-1" / "G1" / "g-1" as free set 1 and "1" as member set 1; anything else is null. */
export function parseTcfTestLabel(raw: string | null | undefined): TcfTestRef | null {
  const match = /^(g-?)?(\d+)$/i.exec(raw?.trim() ?? "");
  if (!match) return null;
  const testNumber = Number(match[2]);
  if (!Number.isSafeInteger(testNumber) || testNumber <= 0) return null;
  return { free: match[1] !== undefined, testNumber };
}
