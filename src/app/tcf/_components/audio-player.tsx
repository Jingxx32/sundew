"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AlertCircle, Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

export interface AudioPlayerHandle {
  togglePlay: () => void;
  rewind: () => void;
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const REWIND_SECONDS = 5;

/**
 * A token-built stand-in for the browser's `<audio controls>` pill, which
 * clashed with the app's beige/blue surface. The signature touch: every
 * rewind or restart leaves a faint mark on the track — the strip becomes a
 * quiet record of how many times this question needed a second listen,
 * which is exactly the signal the planned TCF error loop cares about (see
 * docs/superpowers/specs/2026-07-06-tcf-error-loop-design.md). Marks are
 * visual only this pass — nothing is persisted yet.
 */
export const AudioPlayer = forwardRef<AudioPlayerHandle, { src: string }>(function AudioPlayer(
  { src },
  ref,
) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [rate, setRate] = useState<1 | 0.75>(1);
  const [scars, setScars] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);
  const scrubbingRef = useRef(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setScars([]);
    setFailed(false);
  }, [src]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [src, rate]);

  function retry() {
    setFailed(false);
    audioRef.current?.load();
  }

  function markScar() {
    if (!duration) return;
    setScars((previous) => [...previous, (audioRef.current?.currentTime ?? 0) / duration]);
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  function rewind() {
    const el = audioRef.current;
    if (!el) return;
    markScar();
    el.currentTime = Math.max(0, el.currentTime - REWIND_SECONDS);
    if (el.paused) void el.play();
  }

  function restart() {
    const el = audioRef.current;
    if (!el) return;
    markScar();
    el.currentTime = 0;
    void el.play();
  }

  function seekToClientX(track: HTMLDivElement, clientX: number) {
    const el = audioRef.current;
    if (!el || !duration) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const nextTime = ratio * duration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!duration) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbingRef.current = true;
    seekToClientX(event.currentTarget, event.clientX);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) return;
    seekToClientX(event.currentTarget, event.clientX);
  }

  function handlePointerUp() {
    scrubbingRef.current = false;
  }

  function seekBy(delta: number) {
    const el = audioRef.current;
    if (!el || !duration) return;
    el.currentTime = Math.min(duration, Math.max(0, el.currentTime + delta));
  }

  function handleTrackKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const el = audioRef.current;
    if (!el || !duration) return;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        event.preventDefault();
        seekBy(5);
        break;
      case "ArrowLeft":
      case "ArrowDown":
        event.preventDefault();
        seekBy(-5);
        break;
      case "Home":
        event.preventDefault();
        el.currentTime = 0;
        break;
      case "End":
        event.preventDefault();
        el.currentTime = duration;
        break;
    }
  }

  function toggleRate() {
    const next = rate === 1 ? 0.75 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  useImperativeHandle(ref, () => ({ togglePlay, rewind }));

  const progress = duration ? currentTime / duration : 0;

  return (
    <div className={cn("rounded-[18px] border border-border bg-surface px-4 py-3.5 sm:py-3", !failed && "flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3")}>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={(e) => {
          e.currentTarget.playbackRate = rate;
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = rate;
          setDuration(e.currentTarget.duration);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onError={() => setFailed(true)}
        className="hidden"
      />

      {failed ? (
        <EmptyState
          tone="error"
          icon={<AlertCircle className="h-6 w-6" />}
          title="Audio didn't load"
          action={
            <Button variant="outline" onClick={retry}>
              Try again
            </Button>
          }
        >
          Check your connection and try again. You can still answer.
        </EmptyState>
      ) : (
        <>
          <div className="flex items-center gap-3 sm:contents">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Pause" : "Play"}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground transition-colors touch-manipulation hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 sm:h-[52px] sm:w-[52px]"
            >
              {playing ? (
                <Pause className="h-5 w-5" fill="currentColor" aria-hidden="true" />
              ) : (
                <Play className="h-5 w-5 translate-x-0.5" fill="currentColor" aria-hidden="true" />
              )}
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:order-2">
              <span className="w-9 shrink-0 font-mono text-xs tabular-nums text-muted-foreground sm:w-10 sm:text-[13px]">
                {formatTime(currentTime)}
              </span>
              <div
                role="slider"
                tabIndex={0}
                aria-label="Playback position"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(currentTime)}
                aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onKeyDown={handleTrackKeyDown}
                className="group relative h-8 flex-1 cursor-pointer touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:h-5"
              >
                <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-surface-muted sm:h-1" />
                <div
                  className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent sm:h-1"
                  style={{ width: `${progress * 100}%` }}
                />
                {/* Rewind scars — faint ticks where the listener asked to hear it again. */}
                {scars.map((position, index) => (
                  <div
                    key={index}
                    className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-warning/60 sm:h-2.5"
                    style={{ left: `${position * 100}%` }}
                  />
                ))}
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 -translate-x-1/2 rounded-full bg-accent shadow-2xs transition-transform group-hover:scale-110 sm:h-3 sm:w-3"
                  style={{ left: `${progress * 100}%` }}
                />
              </div>
              <span className="w-9 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground sm:w-10 sm:text-[13px]">
                {formatTime(duration)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 sm:contents">
            <button
              type="button"
              onClick={rewind}
              aria-label={`Rewind ${REWIND_SECONDS} seconds`}
              title={`-${REWIND_SECONDS} s`}
              className="flex shrink-0 items-center gap-1 rounded-full bg-surface-muted/70 px-3 py-1.5 font-mono text-[13px] text-muted-foreground transition-colors touch-manipulation hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:order-1 sm:rounded-lg sm:bg-transparent sm:px-1.5 sm:py-1"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {REWIND_SECONDS}s
            </button>

            <div className="flex items-center gap-2 sm:order-3 sm:gap-2.5">
              <button
                type="button"
                onClick={restart}
                aria-label="Restart"
                className="shrink-0 rounded-full bg-surface-muted/70 px-3 py-1.5 font-mono text-[13px] text-muted-foreground transition-colors touch-manipulation hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:rounded-lg sm:bg-transparent sm:px-1.5 sm:py-1"
              >
                ⟲ 0:00
              </button>

              <button
                type="button"
                onClick={toggleRate}
                aria-label={`Playback speed: ${rate}×`}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 font-mono text-[13px] font-medium transition-colors touch-manipulation hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:rounded-lg sm:px-2 sm:py-1",
                  rate === 0.75 ? "bg-accent-soft text-accent" : "bg-surface-muted/70 text-muted-foreground sm:bg-transparent",
                )}
              >
                {rate}×
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
});
