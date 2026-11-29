import type { Access } from "./features";

/** The free TCF tests (per skill) that guests may practise. */
export const GUEST_TCF_TEST_NUMBERS: readonly number[] = [1, 2];

/** Guests get TCF tests 1 and 2 unless GUEST_TCF_SAMPLE_ENABLED is "false". */
export function guestTcfSampleEnabled(
  env: { NODE_ENV?: string; GUEST_TCF_SAMPLE_ENABLED?: string } = process.env,
): boolean {
  return env.GUEST_TCF_SAMPLE_ENABLED !== "false";
}

/** `full` = whole bank, `sample` = the guest tests only, `none` = locked. */
export type TcfAccess = "full" | "sample" | "none";

export function tcfAccessFor(access: Access, sampleEnabled: boolean): TcfAccess {
  if (access !== "guest") return "full";
  return sampleEnabled ? "sample" : "none";
}

export function isTestNumberInScope(scope: TcfAccess, testNumber: number): boolean {
  if (scope === "full") return true;
  return scope === "sample" && GUEST_TCF_TEST_NUMBERS.includes(testNumber);
}
