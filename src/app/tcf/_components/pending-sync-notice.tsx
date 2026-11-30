"use client";

import { RefreshCw } from "lucide-react";
import { useAccountId } from "@/components/account-session";
import { flushPendingSync, usePendingSyncCount } from "@/lib/tcf/pending-sync";

/** Shown under the site header only while answers are waiting to reach the server. */
export function PendingSyncNotice() {
  const owner = useAccountId();
  const pendingCount = usePendingSyncCount(owner);
  if (pendingCount === 0) return null;

  return (
    <div role="status" className="flex justify-center bg-warning-soft px-4 py-1.5">
      <button
        type="button"
        onClick={() => void flushPendingSync(owner)}
        title="These answers could not be saved to the server. Click to try again now."
        className="flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-medium text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/40"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        {pendingCount} answer{pendingCount > 1 ? "s" : ""} not saved — retry
      </button>
    </div>
  );
}
