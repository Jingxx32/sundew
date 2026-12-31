"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { getSimulation } from "@/lib/actions/speaking-simulation";
import { generateSimulationFeedback, startFollowUp } from "@/lib/actions/speaking-simulation";
import { Button } from "@/components/ui/button";
import { DRILLS, type DrillId } from "@/lib/speaking/scenario";
import { useWavRecorder } from "./use-wav-recorder";
import { routeErrorMessage, userErrorMessage } from "@/lib/user-error";

type State = NonNullable<Awaited<ReturnType<typeof getSimulation>>>;

export function FeedbackWorkbench({ state }: { state: State }) {
  const router = useRouter();
  const { start, stop, isRecording, error: micError } = useWavRecorder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const followUpRequest = useRef<string | null>(null);
  const assessment = state.assessment;

  useEffect(() => {
    if (assessment?.status !== "pending") return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [assessment?.status, router]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); router.refresh(); }
    catch (e) { setError(userErrorMessage(e, "Action failed")); }
    finally { setBusy(false); }
  }
  async function submitFollowUp(id: string) {
    setBusy(true); setError("");
    try {
      const form = new FormData(); form.append("audio", await stop(), "follow-up.wav");
      followUpRequest.current ??= crypto.randomUUID();
      const response = await fetch(`/api/speaking/follow-ups/${id}`, {
        method: "POST", headers: { "idempotency-key": followUpRequest.current }, body: form,
      });
      if (!response.ok) {
        if (response.status === 502) followUpRequest.current = null;
        setError((await routeErrorMessage(response, "Follow-up failed")).message);
        return;
      }
      followUpRequest.current = null;
      router.refresh();
    } catch (e) { setError(userErrorMessage(e, "Follow-up failed")); }
    finally { setBusy(false); }
  }
  if (state.simulation.phase !== "finished") return <p className="mt-8">Finish the conversation before requesting feedback.</p>;
  return <>
    {!assessment && <section className="mt-7 rounded-2xl border border-border bg-surface p-5 shadow-card">
      <p>Generate a practice assessment from the saved conversation.</p>
      <Button className="mt-4" disabled={busy} onClick={() => act(() => generateSimulationFeedback(state.session.id))}>
        {busy ? "Generating…" : "Generate feedback"}
      </Button>
    </section>}
    {assessment?.status === "pending" && (
      <div role="status" className="mt-7 flex items-center gap-2.5 rounded-2xl border border-border bg-surface p-5 text-sm text-muted-foreground shadow-card">
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        Assessment is processing — this page updates automatically…
      </div>
    )}
    {assessment?.status === "failed" && <div className="mt-7 rounded-2xl border border-border bg-surface p-5 shadow-card">
      <p role="alert" className="text-sm text-danger">Feedback could not be validated. Your conversation remains saved.</p>
      <Button variant="outline" className="mt-3" disabled={busy} onClick={() => act(() => generateSimulationFeedback(state.session.id))}>
        Retry feedback
      </Button>
    </div>}
    {assessment?.result && <section className="mt-7 space-y-7">
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-card"><h2 className="font-semibold">Summary</h2><p className="mt-2">{assessment.result.summary}</p></div>
      {assessment.result.strengths.length > 0 && <div><h2 className="text-lg font-semibold">What worked</h2>
        <ul className="mt-3 space-y-3">{assessment.result.strengths.map((item, i) => <li key={i} className="rounded-xl border border-border bg-surface p-4 shadow-card">
          <p>{item.text}</p><p lang="fr" className="mt-2 text-sm text-muted-foreground">Evidence: “{item.quote}”</p>
          <Link href={`/speaking/sessions/${state.session.id}#turn-${item.turnId}`} className="mt-2 inline-block rounded text-sm text-accent underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">See it in the conversation</Link>
        </li>)}</ul></div>}
      {assessment.result.issues.length > 0 && <div><h2 className="text-lg font-semibold">Focus areas</h2>
        <ul className="mt-3 space-y-3">{assessment.result.issues.map((item) => <li key={item.id} className="rounded-xl border border-border bg-surface p-4 shadow-card">
          <p>{item.explanation}</p><p lang="fr" className="mt-2 text-sm text-muted-foreground">You said: “{item.quote}”</p>
          <Link href={`/speaking/sessions/${state.session.id}#turn-${item.turnId}`} className="mt-2 inline-block rounded text-sm text-accent underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">See it in the conversation</Link>
          <p lang="fr" className="mt-2 text-sm">Example: {item.example}</p>
          {item.drillId && state.followUps.length === 0 && (
            <Button variant="outline" size="sm" className="mt-3" disabled={busy} onClick={() => act(() => startFollowUp(assessment.id, item.id))}>
              Practice this point
            </Button>
          )}
        </li>)}</ul></div>}
      {assessment.result.limitations.length > 0 && <div><h2 className="font-semibold">Limits of this feedback</h2>
        <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">{assessment.result.limitations.map((item, i) => <li key={i}>{item}</li>)}</ul>
      </div>}
    </section>}
    {state.followUps.length > 0 && <section className="mt-9"><h2 className="text-xl font-semibold">Follow-up practice</h2>
      {state.followUps.map((item) => {
        const drill = DRILLS[item.drillId as DrillId];
        return <div key={item.id} className="mt-4 rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h3 className="font-semibold">{drill?.title ?? "Focused practice"}</h3>
          <p lang="fr" className="mt-3">{item.prompt}</p>
          <p lang="fr" className="mt-2 text-sm text-muted-foreground">Example: {drill?.example}</p>
          {!item.transcript && (
            <Button className="mt-4" disabled={busy} onClick={() => (isRecording ? submitFollowUp(item.id) : start().catch((e) => setError(String(e))))}>
              {isRecording ? "Stop and save attempt" : "Record an answer"}
            </Button>
          )}
          {item.transcript && <div className="mt-4"><p lang="fr">Your answer: {item.transcript}</p><p className="mt-2 text-sm">{item.feedback}</p>
            {item.audioPath && <audio className="mt-3 w-full" controls preload="none" src={item.audioPath} aria-label="Your follow-up recording" />}</div>}
        </div>;
      })}
    </section>}
    {(error || micError) && <p role="alert" className="mt-5 text-sm text-danger">{error || micError}</p>}
    {busy && <p role="status" className="mt-3 text-sm text-muted-foreground">Processing…</p>}
  </>;
}
