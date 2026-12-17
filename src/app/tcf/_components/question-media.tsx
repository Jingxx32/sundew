"use client";

import { forwardRef, useEffect, useState } from "react";
import Image from "next/image";
import { ReadingPassage } from "./reading-passage";
import { AudioPlayer, type AudioPlayerHandle } from "./audio-player";
import type { TcfQuestionForDrill } from "@/lib/actions/tcf";

/** Renders whichever of image / reading passage / audio the question carries. */
function usePrivateMediaUrl(path: string | null): string | null {
  const [result, setResult] = useState<{ path: string; url: string } | null>(null);

  useEffect(() => {
    if (!path) return;

    const controller = new AbortController();
    void fetch(`/api/media-url?path=${encodeURIComponent(path)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Media URL request failed.");
        return (await response.json()) as { url: string };
      })
      .then(({ url }) => {
        if (!controller.signal.aborted) setResult({ path, url });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.error("Failed to load private media", error);
      });

    return () => controller.abort();
  }, [path]);

  return result?.path === path ? result.url : null;
}

export const QuestionMedia = forwardRef<
  AudioPlayerHandle,
  { question: TcfQuestionForDrill; showTranslation?: boolean }
>(function QuestionMedia({ question: q, showTranslation = false }, audioRef) {
    const imageUrl = usePrivateMediaUrl(q.imagePath);
    const audioUrl = usePrivateMediaUrl(q.audioPath);
    // Every listening type gets a player: on an `image` question the picture is
    // only the referent — the four propositions exist solely in the audio, so
    // without this the question is unanswerable (and the Space-to-play
    // shortcut had nothing to drive).
    const audio =
      q.type === "reading_mcq" ? null : q.audioPath && audioUrl ? (
        <AudioPlayer ref={audioRef} src={audioUrl} />
      ) : (
        <p className="rounded-[18px] border border-dashed border-border px-5 py-4 text-sm text-muted-foreground">
          {q.audioPath ? "Loading audio…" : "Audio not generated yet"}
        </p>
      );

    if (q.type === "image" && q.imagePath && imageUrl) {
      return (
        <div className="space-y-3">
          <Image
            src={imageUrl}
            alt={`Question ${q.orderIndex} image`}
            width={600}
            height={400}
            className="max-h-72 w-full rounded-[18px] border border-border bg-surface object-contain"
            unoptimized
          />
          {audio}
        </div>
      );
    }

    if (q.type === "reading_mcq" && q.passage) {
      return (
        <ReadingPassage
          key={q.id}
          passage={q.passage}
          translationEn={showTranslation ? q.translationEn : null}
        />
      );
    }

    if (q.type === "reading_mcq" && !q.passage && q.imagePath && imageUrl) {
      return (
        <Image
          src={imageUrl}
          alt={`Question ${q.orderIndex} document`}
          width={800}
          height={520}
          className="w-full rounded-[18px] border border-border bg-surface object-contain"
          unoptimized
        />
      );
    }

    return audio;
  },
);
