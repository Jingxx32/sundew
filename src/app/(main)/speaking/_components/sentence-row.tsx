"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square, RotateCcw } from "lucide-react";
import type { TurnAssessment } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { USER_ERROR_MESSAGES, type UserErrorCode } from "@/lib/user-error";
import { useWavRecorder } from "./use-wav-recorder";
import { WordScores } from "./word-scores";

export type SentenceResult = { transcript: string } & TurnAssessment;

type Props = {
  index: number;
  sentence: string;
  /** "score" sends each recording to Azure; "playback" keeps it in the browser (no AI). */
  mode: "score" | "playback";
  active: boolean;
  sessionId: string | null;
  result: SentenceResult | null;
  onResult: (r: SentenceResult) => void;
};

export function SentenceRow({ index, sentence, mode, active, sessionId, result, onResult }: Props) {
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
      if (mode === "playback") {
        keepForPlayback(blob);
        return;
      }
      const form = new FormData();
      form.append("audio", blob, "sentence.wav");
      form.append("referenceText", sentence);
      if (sessionId) {
        form.append("sessionId", sessionId);
        form.append("orderIndex", String(index));
      }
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
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-xl bg-surface-muted px-4 py-3">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={handleToggle}
          disabled={!active || busy}
          aria-label={
            !active
              ? `Start practice to record sentence ${index + 1}`
              : isRecording
                ? `Stop recording sentence ${index + 1}`
                : `Record sentence ${index + 1}`
          }
          title={active ? (isRecording ? "Stop" : "Record") : "Start practice first"}
          className={cn(
            "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
            isRecording
              ? "animate-pulse bg-danger text-white"
              : active
                ? "bg-accent-soft text-accent hover:bg-accent hover:text-white"
                : "bg-surface-muted text-subtle-foreground",
          )}
        >
          {busy ? (
            <RotateCcw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : isRecording ? (
            <Square className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          {result ? (
            <WordScores words={result.words} />
          ) : (
            <p className="text-[15px] leading-relaxed">{sentence}</p>
          )}
          {result && (
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              <span className="font-mono font-semibold text-accent">{Math.round(result.pronunciationScore)}</span>
              {" · "}accuracy {Math.round(result.accuracyScore)} · fluency{" "}
              {Math.round(result.fluencyScore)}
            </p>
          )}
          {mode === "playback" && playbackUrl && (
            <audio controls src={playbackUrl} className="mt-2 h-8 w-full max-w-xs" aria-label="Your recording" />
          )}
          {(error || micError) && <p className="mt-1 text-xs text-danger">{error ?? micError}</p>}
        </div>
      </div>
    </li>
  );
}
