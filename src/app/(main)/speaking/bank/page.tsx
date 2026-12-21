export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { pageGate } from "@/lib/access/page-gate";
import { requirePageUser } from "@/lib/auth/session";
import { canUse } from "@/lib/access/features";
import { listSpeakingBankData } from "@/lib/actions/tcf-speaking";
import { SpeakingBankView } from "./_components/speaking-bank-view";

export const metadata: Metadata = { title: "Speaking bank" };

export default async function SpeakingBankPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const locked = await pageGate("speaking");
  if (locked) return locked;

  const [{ tab }, user, data] = await Promise.all([searchParams, requirePageUser(), listSpeakingBankData()]);
  const initialTab = tab === "t3" || tab === "sets" ? tab : "t2";
  const canUseAi = canUse(user.access, "ai") === true;

  // PracticeShell's negative margins expect the /tcf layout's main padding; (main) has none.
  return (
    <div className="px-4 py-5 md:px-10 md:py-10">
      <SpeakingBankView
        scope={data.scope}
        canUseAi={canUseAi}
        initialTab={initialTab}
        tache2={data.tache2}
        tache3={data.tache3}
        sets={data.sets}
      />
    </div>
  );
}
