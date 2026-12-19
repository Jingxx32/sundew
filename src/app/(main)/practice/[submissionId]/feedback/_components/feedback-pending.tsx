"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { FeedbackRetry } from "./feedback-retry";

/** after() isn't durable — a dev-server restart mid-generation strands the
 *  submission in 'pending'. Past this age we stop spinning and offer retry. */
const STALE_PENDING_MS = 3 * 60_000;

/** Shown while feedback generates in the background (after()); polls until the
 *  server component re-renders with feedback (status flips to ready/failed).
 *  If the submission has been pending past the staleness window, the background
 *  job likely died with the process — switch to the retry card. */
export function FeedbackPending({
  submissionId,
  submittedAtMs,
}: {
  submissionId: string;
  submittedAtMs: number;
}) {
  const router = useRouter();
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const check = () => setStale(Date.now() - submittedAtMs > STALE_PENDING_MS);
    check();
    const t = setInterval(() => {
      check();
      router.refresh();
    }, 4000);
    return () => clearInterval(t);
  }, [router, submittedAtMs]);

  if (stale) return <FeedbackRetry submissionId={submissionId} stalePending />;

  return (
    <div role="status" className="w-full space-y-4 rounded-2xl border border-border bg-surface px-6 py-8 text-center shadow-card">
      <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" aria-hidden="true" />
      <h2 className="text-lg font-semibold">Generating feedback…</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Your writing is saved. The AI is analysing it — this usually takes 20–40
        seconds. This page updates automatically.
      </p>
    </div>
  );
}
