export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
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

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <Link
        href="/speaking"
        className="inline-flex items-center gap-1 rounded text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Speaking
      </Link>

      <header className="mt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">
          TCF Canada · Expression orale
        </p>
        <h1 className="mt-1.5 text-[36px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[48px]">
          Speaking bank
        </h1>
        <p className="mt-2 max-w-2xl text-[16px] text-muted-foreground">
          Deduplicated OPAL past prompts (2024–2026) organized by scenario, frequency, and exam sets.
        </p>
      </header>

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
