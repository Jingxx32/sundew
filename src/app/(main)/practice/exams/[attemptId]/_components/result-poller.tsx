"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { RetryGradingButton } from "./retry-grading-button";

/** Matches the server's GRADING_STALE_MS: past it the background job is presumed dead. */
const STALE_MS = 5 * 60_000;

/** Refreshes the result while the three tasks are graded; offers a retry if grading stalls. */
export function ResultPoller({ attemptId, handedInAtMs }: { attemptId: string; handedInAtMs: number | null }) {
  const router = useRouter();
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const check = () => setStale(handedInAtMs !== null && Date.now() - handedInAtMs > STALE_MS);
    check();
    const t = setInterval(() => {
      check();
      router.refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [router, handedInAtMs]);

  if (stale) {
    return (
      <div className="space-y-3">
        <p className="text-[15px] text-muted-foreground">Grading is taking longer than it should.</p>
        <RetryGradingButton attemptId={attemptId} />
      </div>
    );
  }
  return (
    <p className="flex items-center gap-2 text-[15px] text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
      Grading your three tasks… This page updates automatically.
    </p>
  );
}
