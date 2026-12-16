/** Whether an entry card shows, generates or skips the AI extras. Pure; client and server. */
import { canUse, type Access } from "@/lib/access/features";
import type { DictEntrySource } from "./types";

export function extrasPolicy(access: Access, entry: { aiExtras: unknown | null; source: DictEntrySource }): "show" | "generate" | "none" {
  if (entry.aiExtras) return "show";
  return canUse(access, "ai") === true ? "generate" : "none";
}
