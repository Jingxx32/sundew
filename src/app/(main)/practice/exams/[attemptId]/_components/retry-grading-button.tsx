"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retryWritingExamGrading } from "@/lib/actions/tcf-writing";
import { userErrorMessage } from "@/lib/user-error";

/** Re-runs grading for the tasks that failed, then scores the set. */
export function RetryGradingButton({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function retry() {
    setError(null);
    startTransition(async () => {
      try {
        const { ok } = await retryWritingExamGrading(attemptId);
        if (!ok) setError("Grading didn't finish. Try again in a moment.");
        router.refresh();
      } catch (err) {
        setError(userErrorMessage(err, "Couldn't retry grading. Try again."));
      }
    });
  }

  return (
    <div className="space-y-2">
      <Button onClick={retry} disabled={isPending}>
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RotateCw className="h-4 w-4" aria-hidden="true" />}
        {isPending ? "Grading… (about a minute)" : "Retry grading"}
      </Button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
