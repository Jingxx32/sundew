"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRONUNCIATION_SECONDS } from "@/lib/speaking/audio";
import type { SegmentAssessment } from "@/lib/speech/merge-segments";
import { useWavRecorder } from "./use-wav-recorder";
import { WordScores } from "./word-scores";

const FAILED = "Couldn't score this recording. Your mark is not affected.";

/** One recording of up to a minute, scored by Azure. It is shown beside the mark and never changes it. */
export function PronunciationCheck({ practiceId, initial }: { practiceId: string; initial: SegmentAssessment | null }) {
  const { isRecording, start, stop, error: micError } = useWavRecorder(PRONUNCIATION_SECONDS);
  const [result, setResult] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const playbackUrlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
  }, []);

  function keepForPlayback(blob: Blob) {
    if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
    playbackUrlRef.current = URL.createObjectURL(blob);
    setPlaybackUrl(playbackUrlRef.current);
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
      keepForPlayback(blob);
      const form = new FormData();
      form.append("audio", blob, "pronunciation.wav");
      const res = await fetch(`/api/speaking/pronunciation/${practiceId}`, { method: "POST", body: form });
      if (res.ok) setResult(await res.json());
      else setError(res.status === 422 ? "No speech detected. Try again, a bit louder." : FAILED);
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted-foreground" aria-live="polite">
          {busy
            ? "Scoring your recording. This takes about half a minute."
            : isRecording
              ? "Recording…"
              : "Answer once more, out loud, for up to a minute."}
        </p>
        <Button variant={isRecording ? "danger" : "soft"} onClick={handleToggle} disabled={busy}>
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isRecording ? (
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
          {busy ? "Scoring…" : isRecording ? "Stop" : result ? "Record again" : "Record"}
        </Button>
      </div>
      {(error || micError) && <p role="alert" className="mt-2 text-sm text-danger">{error ?? micError}</p>}
      {playbackUrl && <audio controls src={playbackUrl} className="mt-3 h-9 w-full max-w-sm" aria-label="Your recording" />}
      {result && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="mb-2 text-[15px] font-semibold tabular-nums">
            Accuracy {Math.round(result.accuracyScore)} · Fluency {Math.round(result.fluencyScore)}
          </p>
          <WordScores words={result.words} />
        </div>
      )}
    </div>
  );
}
