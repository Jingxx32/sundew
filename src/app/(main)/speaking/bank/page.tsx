export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { pageGate } from "@/lib/access/page-gate";
import { requirePageUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { listSpeakingBankData } from "@/lib/actions/tcf-speaking";
import { simulationEnabled } from "@/lib/speaking/operations";
import { SpeakingBankView } from "./_components/speaking-bank-view";

export const metadata: Metadata = { title: "Speaking bank" };

export default async function SpeakingBankPage() {
  const locked = await pageGate("speaking");
  if (locked) return locked;

  const [user, data] = await Promise.all([requirePageUser(), listSpeakingBankData()]);
  const canSimulate = canUse(user.access, "ai") === true && simulationEnabled();

  // PracticeShell's negative margins expect the /tcf layout's main padding; (main) has none.
  return (
    <div className="px-4 py-5 md:px-10 md:py-10">
      <SpeakingBankView
        scope={data.scope}
        canSimulate={canSimulate}
        tache2={data.tache2}
        tache3={data.tache3}
        sets={data.sets}
      />
    </div>
  );
}
