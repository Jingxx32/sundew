"use client";

import { useState } from "react";
import { Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { frenchSpacing } from "@/lib/text";

/**
 * The listening transcript above the player: blurred until asked for, unless "Always show"
 * is on. The parent keys it by question, so a reveal never carries over to the next one.
 * The English tab shows the machine translation and shares the French tab's reveal.
 */
export function TranscriptPanel({
  transcript,
  transcriptEn,
  alwaysShow,
  onAlwaysShowChange,
}: {
  transcript: string | null;
  transcriptEn: string | null;
  alwaysShow: boolean;
  onAlwaysShowChange: (on: boolean) => void;
}) {
  const [tab, setTab] = useState<"fr" | "en">("fr");
  const [shown, setShown] = useState(alwaysShow);

  function toggleAlwaysShow() {
    const next = !alwaysShow;
    onAlwaysShowChange(next);
    if (next) setShown(true);
  }

  const tabClass = (active: boolean) =>
    cn(
      "flex items-center gap-2 px-3.5 py-3.5 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50",
      active ? "text-foreground shadow-[inset_0_-2px_0_var(--foreground)]" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <section className="overflow-hidden rounded-[18px] border border-border bg-surface" aria-label="Transcript">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border pl-3 pr-2">
        <div className="flex gap-1" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "fr"} onClick={() => setTab("fr")} className={tabClass(tab === "fr")}>
            Français
          </button>
          <button type="button" role="tab" aria-selected={tab === "en"} onClick={() => setTab("en")} className={tabClass(tab === "en")}>
            English
          </button>
        </div>
        {transcript && (
          <div className="flex items-center gap-2.5 py-1.5 text-sm text-muted-foreground">
            <button
              type="button"
              role="switch"
              aria-checked={alwaysShow}
              onClick={toggleAlwaysShow}
              className="flex items-center gap-2 rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              Always show
              <span className={cn("relative h-5 w-9 rounded-full transition-colors", alwaysShow ? "bg-primary" : "bg-border")}>
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-surface shadow-sm transition-[left]",
                    alwaysShow ? "left-[18px]" : "left-0.5",
                  )}
                />
              </span>
            </button>
            {shown && (tab === "fr" || transcriptEn) && (
              <Button variant="outline" size="sm" className="h-8 text-sm" onClick={() => setShown(false)}>
                Hide
              </Button>
            )}
          </div>
        )}
      </div>

      {!transcript ? (
        <EmptyState tone="none" icon={<Minus className="h-6 w-6" />} title="No transcript for this question" className="px-7 py-6">
          Listen to the audio; the explanation after you answer may still quote the key lines.
        </EmptyState>
      ) : tab === "en" && !transcriptEn ? (
        <EmptyState
          tone="none"
          icon={<Minus className="h-6 w-6" />}
          title="No English translation for this question"
          className="px-7 py-6"
          action={
            <Button variant="outline" onClick={() => setTab("fr")}>
              Show French
            </Button>
          }
        >
          Read the French transcript instead.
        </EmptyState>
      ) : (
        <div className="relative min-h-[120px] px-[22px] py-[18px]">
          <p
            lang={tab === "en" ? "en" : "fr"}
            className={cn("reading-prose whitespace-pre-wrap", !shown && "select-none opacity-70 blur-[6px]")}
            aria-hidden={!shown}
          >
            {tab === "en" ? transcriptEn : frenchSpacing(transcript)}
          </p>
          {!shown && (
            <div className="absolute inset-0 grid place-items-center">
              <Button variant="strong" size="lg" onClick={() => setShown(true)}>
                Show transcript
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
