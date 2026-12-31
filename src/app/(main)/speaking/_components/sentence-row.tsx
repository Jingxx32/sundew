"use client";

import { useEffect, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Mic, Square, Loader2 } from "lucide-react";
import type { TurnAssessment } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { USER_ERROR_MESSAGES, userErrorMessage, type UserErrorCode } from "@/lib/user-error";
import { useWavRecorder } from "./use-wav-recorder";
import { WordScores } from "./word-scores";

export type SentenceResult = { transcript: string } & TurnAssessment;

type Props = {
  index: number;
  sentence: string;
  /** Gives the session a recording is scored in; null keeps recordings in the browser (no AI). */
  ensureSession: (() => Promise<string>) | null;
  result: SentenceResult | null;
  onResult: (r: SentenceResult) => void;
};

export function SentenceRow({ index, sentence, ensureSession, result, onResult }: Props) {
  const { isRecording, start, stop, error: micError } = useWavRecorder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const playbackUrlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
  }, []);

  function keepForPlayback(blob: Blob) {
    if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
    const url = URL.createObjectURL(blob);
    playbackUrlRef.current = url;
    setPlaybackUrl(url);
  }

  async function handleToggle() {
    setError(null);
    if (!isRecording) {
      await start().catch(() => {});
      return;
    }
    setBusy(true);
    try {
      const blob = await stop();
      if (!ensureSession) {
        keepForPlayback(blob);
        return;
      }
      const sessionId = await ensureSession();
      const form = new FormData();
      form.append("audio", blob, "sentence.wav");
      form.append("referenceText", sentence);
      form.append("sessionId", sessionId);
      form.append("orderIndex", String(index));
      const res = await fetch("/api/speaking/assess", { method: "POST", body: form });
      if (res.status === 422) {
        setError("No speech detected — try again, a bit louder.");
        return;
      }
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        const code = (body as { code?: unknown } | null)?.code;
        if (typeof code === "string" && Object.hasOwn(USER_ERROR_MESSAGES, code)) {
          setError(USER_ERROR_MESSAGES[code as UserErrorCode]);
        } else {
          setError("Couldn't score this recording right now. Please try again.");
        }
        return;
      }
      onResult(await res.json());
    } catch (err) {
      unstable_rethrow(err);
      setError(userErrorMessage(err, "Couldn't score this recording right now. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex items-start gap-3.5 px-5 py-4 sm:px-6">
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        aria-label={isRecording ? `Stop recording sentence ${index + 1}` : `Record sentence ${index + 1}`}
        title={isRecording ? "Stop" : "Record"}
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          isRecording ? "animate-pulse bg-danger text-white" : "bg-accent-soft text-accent hover:bg-accent hover:text-white",
        )}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : isRecording ? (
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Mic className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
      <div className="min-w-0 flex-1 pt-2">
        {result ? <WordScores words={result.words} /> : <p lang="fr" className="text-[17px] leading-relaxed">{sentence}</p>}
        {result && (
          <p className="mt-1.5 text-sm tabular-nums text-muted-foreground">
            <span className="font-bold text-accent">{Math.round(result.pronunciationScore)}</span>
            {" · "}accuracy {Math.round(result.accuracyScore)} · fluency {Math.round(result.fluencyScore)}
          </p>
        )}
        {playbackUrl && <audio controls src={playbackUrl} className="mt-2 h-8 w-full max-w-xs" aria-label="Your recording" />}
        {(error || micError) && <p role="alert" className="mt-1.5 text-sm text-danger">{error ?? micError}</p>}
      </div>
    </li>
  );
}
