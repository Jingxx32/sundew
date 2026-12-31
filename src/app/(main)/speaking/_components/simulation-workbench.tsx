"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import type { getSimulation } from "@/lib/actions/speaking-simulation";
import { beginSimulation, deleteSimulation, finishSimulation, flagSimulationTranscription } from "@/lib/actions/speaking-simulation";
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
import { useWavRecorder } from "./use-wav-recorder";
import { routeErrorMessage, userErrorMessage } from "@/lib/user-error";

type State = NonNullable<Awaited<ReturnType<typeof getSimulation>>>;

export function SimulationWorkbench({ state }: { state: State }) {
  const router = useRouter();
  const { start, stop, isRecording, error: micError } = useWavRecorder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const pendingTurn = useRef<{ key: string; audio: Blob } | null>(null);
  const [retryPending, setRetryPending] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setNow(Date.now()));
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.cancelAnimationFrame(frame);
      clearInterval(id);
    };
  }, []);
  const sim = state.simulation;
  const sessionId = state.session.id;
  const seconds = now === 0 ? null : sim.phase === "preparing"
    ? Math.max(0, Math.ceil((new Date(sim.preparationEndsAt).getTime() - now) / 1000))
    : sim.phase === "conversing" && sim.conversationEndsAt
      ? Math.max(0, Math.ceil((Math.min(new Date(sim.conversationEndsAt).getTime() + sim.excludedWaitMs,
        new Date(sim.preparationEndsAt).getTime() + 480_000) - now) / 1000)) : 0;
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); router.refresh(); }
    catch (e) { setError(userErrorMessage(e, "Action failed")); }
    finally { setBusy(false); }
  }
  async function submitTurn() {
    setBusy(true); setError("");
    try {
      pendingTurn.current ??= { audio: await stop(), key: crypto.randomUUID() };
      setRetryPending(true);
      const form = new FormData(); form.append("audio", pendingTurn.current.audio, "turn.wav");
      const response = await fetch(`/api/speaking/sessions/${sessionId}/turns`, {
        method: "POST", headers: { "idempotency-key": pendingTurn.current.key }, body: form,
      });
      if (!response.ok) {
        pendingTurn.current = null;
        setRetryPending(false);
        setError((await routeErrorMessage(response, "Turn was not saved")).message);
        return;
      }
      const result = await response.json();
      if (result.status === "silence") setError("No usable speech detected. Please try again.");
      if (result.status === "processing") setError("This turn is still processing; refresh to see saved progress.");
      if (result.status === "partial") setError("Your speech was saved, but the partner response did not finish. You can continue or end this session.");
      if (result.status === "failed") setError("This turn failed before any speech was saved. Record a new turn to continue.");
      if (result.status !== "processing") { pendingTurn.current = null; setRetryPending(false); }
      router.refresh();
    } catch (e) { setError(userErrorMessage(e, "Audio upload failed")); }
    finally { setBusy(false); }
  }
  async function removeSession() {
    setBusy(true); setError("");
    try {
      await deleteSimulation(sessionId);
      setDeleteOpen(false);
      router.push("/speaking/task-2");
    } catch (e) {
      setError(userErrorMessage(e, "Could not delete session"));
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-3xl px-5 py-6 sm:px-10 sm:py-10">
      <Link
        href="/speaking/task-2"
        className="inline-flex items-center gap-1 rounded text-[15px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Tâche 2 simulation
      </Link>
      <h1 className="mt-2.5 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] sm:text-[34px]">{sim.scenarioSnapshot.title}</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        {sim.phase === "preparing"
          ? "Preparation"
          : sim.phase === "conversing"
            ? "Conversation · Waiting for an answer doesn't use up your time"
            : "Conversation saved"}
      </p>
      <section className="mt-7 rounded-2xl border border-border bg-surface p-6 shadow-card">
        <p lang="fr" className="text-[17px] leading-relaxed">{sim.scenarioSnapshot.instruction}</p>
        {sim.phase !== "finished" && (
          <p className="mt-5 font-mono text-3xl font-bold tabular-nums" aria-label={seconds === null ? "Timer loading" : `${seconds} seconds remaining`}>
            {seconds === null ? "--:--" : `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`}
          </p>
        )}
        {sim.phase === "preparing" && (
          <Button className="mt-5" disabled={busy} onClick={() => act(() => beginSimulation(sessionId, sim.revision))}>
            Begin conversation
          </Button>
        )}
        {sim.phase === "conversing" && (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              disabled={busy || (seconds === 0 && !isRecording && !retryPending)}
              onClick={() => (isRecording || pendingTurn.current ? submitTurn() : start().catch((e) => setError(String(e))))}
            >
              {isRecording ? "Stop and send" : retryPending ? "Retry submission" : "Record a question"}
            </Button>
            <Button
              variant="outline"
              disabled={busy || isRecording}
              onClick={() => act(() => finishSimulation(sessionId, seconds === 0 ? "time_expired" : "user_finished"))}
            >
              Finish conversation
            </Button>
          </div>
        )}
        {sim.phase === "finished" && (
          <Button asChild className="mt-5">
            <Link href={`/speaking/sessions/${sessionId}/feedback`}>View feedback and follow-up</Link>
          </Button>
        )}
        {(error || micError) && <p role="alert" className="mt-4 text-sm text-danger">{error || micError}</p>}
        {busy && <p role="status" className="mt-3 text-sm text-muted-foreground">Processing…</p>}
      </section>
      <section className="mt-8" aria-labelledby="transcript-heading">
        <h2 id="transcript-heading" className="text-xl font-semibold">Saved conversation</h2>
        {state.turns.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No confirmed turns yet. Audio still in your browser is not saved.</p>
        ) : (
          <ol className="mt-4 space-y-3">
            {state.turns.map((turn) => (
              <li id={`turn-${turn.id}`} key={turn.id} className="scroll-mt-6 rounded-xl border border-border bg-surface p-4 shadow-card target:ring-2 target:ring-accent/50">
                <p className="text-xs font-semibold uppercase tracking-wide text-accent">{turn.role === "user" ? "You" : "Partner"}</p>
                <p lang="fr" className="mt-2 leading-relaxed">{turn.text}</p>
                {turn.role === "user" &&
                  (turn.transcriptionDisputedAt ? (
                    <p className="mt-2 text-xs text-muted-foreground">Transcription flagged as inaccurate; excluded from new feedback.</p>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(() => flagSimulationTranscription(sessionId, turn.id))}
                      className="mt-2 rounded text-sm text-accent underline hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
                    >
                      Flag inaccurate transcription
                    </button>
                  ))}
                {turn.audioPath && <audio className="mt-3 w-full" controls preload="none" src={turn.audioPath} aria-label={`${turn.role === "user" ? "Your" : "Partner's"} recording`} />}
                {turn.role === "examiner" && !turn.audioPath && <p className="mt-2 text-xs text-muted-foreground">Audio unavailable for this reply.</p>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="mt-10">
        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-soft hover:text-danger" disabled={busy}>
              Delete this session
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete this session?</DialogTitle>
              <DialogDescription>
                This permanently deletes the practice session, transcript, feedback, and saved recordings.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button variant="danger" disabled={busy} onClick={removeSession}>
                Delete session
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
