import "server-only";

import { FeaturePreview } from "@/components/feature-preview";
import { requirePageUser } from "@/lib/auth/session";
import { guestTcfSampleEnabled, tcfAccessFor } from "./tcf-scope";

/** For TCF pages: `locked` is the guest preview to return instead of the page, or null when allowed. */
export async function tcfPracticePageGate(): Promise<{ locked: React.ReactElement | null; sampleOnly: boolean }> {
  const user = await requirePageUser();
  const scope = tcfAccessFor(user.access, guestTcfSampleEnabled());
  return {
    locked: scope === "none" ? <FeaturePreview feature="tcf" /> : null,
    sampleOnly: scope === "sample",
  };
}
