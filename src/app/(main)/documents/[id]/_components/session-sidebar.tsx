"use client";

import { useEffect, useState } from "react";
import { Clock, BookOpen, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  savedWords: string[];
  isGenerating: boolean;
  writingLocked?: boolean;
  onGenerateFromWords: () => void;
};

export function SessionSidebar({ savedWords, isGenerating, writingLocked = false, onGenerateFromWords }: Props) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const timeStr =
    minutes > 0
      ? `${minutes}m ${secs.toString().padStart(2, "0")}s`
      : `${secs}s`;

  return (
    <>
      {savedWords.length > 0 && (
        <aside className="mx-auto w-full max-w-[740px] px-5 pb-10 sm:px-10 xl:hidden">
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-accent">Saved in this session</div>
                <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                  {savedWords.length} word{savedWords.length !== 1 ? "s" : ""} · reading {timeStr}
                </p>
              </div>
              <Button
                variant="soft"
                size="sm"
                disabled={isGenerating || writingLocked}
                onClick={onGenerateFromWords}
              >
                {isGenerating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Task from these {savedWords.length} word{savedWords.length !== 1 ? "s" : ""}
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {savedWords.map((word) => (
                <span
                  key={word}
                  className="rounded-lg border border-border/70 bg-surface-muted px-2.5 py-1 text-xs font-medium text-foreground"
                >
                  {word}
                </span>
              ))}
            </div>
          </div>
        </aside>
      )}

      <aside className="hidden flex-col border-l border-border/60 bg-surface-muted/40 px-6 py-10 xl:flex">
      <div className="mb-5 text-xs font-semibold text-accent">
        This Session
      </div>

      {/* Stats row */}
      <div className="flex gap-4 mb-6">
        <Stat icon={<Clock className="h-3.5 w-3.5" />} label="Reading" value={timeStr} />
        <Stat
          icon={<BookOpen className="h-3.5 w-3.5" />}
          label="Looked up"
          value={String(savedWords.length)}
        />
      </div>

      {/* Vocabulary list */}
      {savedWords.length === 0 ? (
        <p className="text-xs text-muted-foreground leading-relaxed">
          Select any word in the text to look it up and save it here.
        </p>
      ) : (
        <div className="space-y-1 flex-1">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">
            Saved vocabulary
          </div>
          {savedWords.map((word) => (
            <div
              key={word}
              className="text-sm text-foreground bg-surface rounded-lg px-3 py-1.5 border border-border/60"
            >
              {word}
            </div>
          ))}
        </div>
      )}

      {/* Generate from words button — shown once at least one word is saved */}
      {savedWords.length > 0 && (
        <div className="mt-6 border-t border-border/60 pt-6">
          <Button
            variant="soft"
            size="sm"
            disabled={isGenerating || writingLocked}
            onClick={onGenerateFromWords}
            className="w-full"
          >
            {isGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Task from these {savedWords.length} word{savedWords.length !== 1 ? "s" : ""}
          </Button>
        </div>
      )}
    </aside>
    </>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
