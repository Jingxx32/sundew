import type { Access } from "./features";

/** The one TCF test (per skill) that guests may practise. */
export const GUEST_TCF_TEST_NUMBER = 1;

/** Guests get TCF test 1 unless GUEST_TCF_SAMPLE_ENABLED is "false". */
export function guestTcfSampleEnabled(
  env: { NODE_ENV?: string; GUEST_TCF_SAMPLE_ENABLED?: string } = process.env,
): boolean {
  return env.GUEST_TCF_SAMPLE_ENABLED !== "false";
}

/** `full` = whole bank, `sample` = test 1 only, `none` = locked. */
export type TcfAccess = "full" | "sample" | "none";

export function tcfAccessFor(access: Access, sampleEnabled: boolean): TcfAccess {
  if (access !== "guest") return "full";
  return sampleEnabled ? "sample" : "none";
}

export function isTestNumberInScope(scope: TcfAccess, testNumber: number): boolean {
  if (scope === "full") return true;
  return scope === "sample" && testNumber === GUEST_TCF_TEST_NUMBER;
}
