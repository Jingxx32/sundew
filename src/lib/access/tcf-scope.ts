import type { Access } from "./features";

/** Guests get the free TCF sets (G-1, G-2, …) unless GUEST_TCF_SAMPLE_ENABLED is "false". */
export function guestTcfSampleEnabled(
  env: { NODE_ENV?: string; GUEST_TCF_SAMPLE_ENABLED?: string } = process.env,
): boolean {
  return env.GUEST_TCF_SAMPLE_ENABLED !== "false";
}

/** `full` = whole bank, `sample` = the free sets only, `none` = locked. */
export type TcfAccess = "full" | "sample" | "none";

export function tcfAccessFor(access: Access, sampleEnabled: boolean): TcfAccess {
  if (access !== "guest") return "full";
  return sampleEnabled ? "sample" : "none";
}

export function isSetInScope(scope: TcfAccess, set: { free: boolean }): boolean {
  if (scope === "full") return true;
  return scope === "sample" && set.free;
}
