"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startSimulation } from "@/lib/actions/speaking-simulation";
import { pickRandomBankTask2Id } from "@/lib/actions/tcf-speaking";
import { userErrorMessage } from "@/lib/user-error";

export function StartPractice({ enabled, bankTaskId }: { enabled: boolean; bankTaskId?: string }) {
  const router = useRouter();
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start() {
    key.current ??= crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      router.push(`/speaking/sessions/${await startSimulation(key.current, bankTaskId)}`);
    } catch (e) {
      setError(userErrorMessage(e, "Could not start practice"));
      setBusy(false);
    }
  }
  return (
    <>
      <Button type="button" size="lg" onClick={start} disabled={!enabled || busy}>
        {busy ? "Starting…" : "Start Task 2 practice"}
      </Button>
      {!enabled && <p className="mt-2 text-sm text-muted-foreground">The private voice pilot is currently unavailable.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </>
  );
}

export function RandomTask2Button({ currentTaskId }: { currentTaskId?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function shuffle() {
    setBusy(true);
    try {
      const id = await pickRandomBankTask2Id(currentTaskId);
      if (id) router.push(`/speaking/task-2?task=${id}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button type="button" variant="soft" size="sm" onClick={shuffle} disabled={busy}>
      <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
      {busy ? "Picking…" : "Random OPAL prompt"}
    </Button>
  );
}
