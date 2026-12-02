/** Whether an entry card shows, generates or skips the AI extras. Pure; client and server. */
import type { Access } from "@/lib/access/features";
import type { DictEntrySource } from "./types";

export function extrasPolicy(access: Access, entry: { aiExtras: unknown | null; source: DictEntrySource }): "show" | "generate" | "none" {
  if (entry.aiExtras) return "show";
  return access === "guest" ? "none" : "generate";
}
