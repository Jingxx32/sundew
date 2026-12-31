"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openSpeakingBankPrompt } from "@/lib/actions/tcf-speaking";
import { userErrorMessage } from "@/lib/user-error";

/** Opens one bank prompt in the pronunciation lab. */
export function QuickLabButton({ taskId }: { taskId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function open() {
    setError(null);
    startTransition(async () => {
      try {
        const { promptId } = await openSpeakingBankPrompt(taskId);
        router.push(`/speaking/${promptId}/script`);
      } catch (err) {
        unstable_rethrow(err);
        setError(userErrorMessage(err, "Couldn't open a prompt. Try again."));
      }
    });
  }

  return (
    <>
      <Button size="lg" onClick={open} disabled={pending}>
        {pending ? "Opening…" : "Start Tâche 2"}
        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </Button>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </>
  );
}
