"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resetTcfLevelProgress, type TcfLevel } from "@/lib/actions/tcf";
import { userErrorMessage } from "@/lib/user-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Sits outside the level cell's link, so opening it never follows the link. */
export function LevelResetButton({
  skill,
  level,
  answered,
  className,
}: {
  skill: "listening" | "reading";
  level: TcfLevel;
  answered: number;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (answered === 0) return null;

  function confirm() {
    setError(null);
    startTransition(async () => {
      try {
        await resetTcfLevelProgress(skill, level);
        setOpen(false);
        router.refresh();
      } catch (err) {
        setError(userErrorMessage(err, "Reset failed. Try again."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setError(null); }}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Reset ${level} progress`}
          className={`inline-flex min-h-7 items-center rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${className ?? ""}`}
        >
          Reset
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset {level}?</DialogTitle>
          <DialogDescription>
            This deletes your answers to {answered} {level} {answered === 1 ? "question" : "questions"}. Mistakes and
            mastered counts for {level} go back to zero. Mock exam scores are kept. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="mb-3 text-sm text-danger">{error}</p>}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button variant="danger" disabled={pending} onClick={confirm}>
            Reset {level}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
