"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startWritingExam } from "@/lib/actions/tcf-writing";
import { userErrorMessage } from "@/lib/user-error";

/** Opens (or resumes) a mock exam run for one set, then goes to the exam page. */
export function StartExamButton({ setId }: { setId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function start() {
    setError(null);
    startTransition(async () => {
      try {
        const attemptId = await startWritingExam(setId);
        router.push(`/tcf/writing/exam?attempt=${attemptId}`);
      } catch (err) {
        setError(userErrorMessage(err, "Couldn't start this exam. Try again."));
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" onClick={start} disabled={isPending}>
        {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Start
      </Button>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
