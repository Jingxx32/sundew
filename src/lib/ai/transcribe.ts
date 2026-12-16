// Plain server module (not a "use server" Server Action file): called only from
// server actions in lib/actions, never directly from the client.

import { toFile } from "openai";
import { fetchPublicUrlBounded } from "@/lib/security/safe-url";
import { getOpenAI, MODELS } from "./client";

export type WordTiming = { word: string; start: number; end: number };

export type TranscribeResult =
  | { ok: true; text: string; words: WordTiming[]; durationSec: number }
  | { ok: false; error: "too_large" | "fetch_failed" | "transcribe_failed" };

/** Whisper hard limit on a single uploaded file. */
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export async function transcribePodcast(
  mp3Url: string,
): Promise<TranscribeResult> {
  const fetched = await fetchPublicUrlBounded(mp3Url, MAX_AUDIO_BYTES);
  if (!fetched.ok) {
    return { ok: false, error: fetched.error === "too_large" ? "too_large" : "fetch_failed" };
  }
  const buf = fetched.buffer;

  try {
    const transcription = await (await getOpenAI("transcribe")).audio.transcriptions.create({
      file: await toFile(buf, "episode.mp3"),
      model: MODELS.transcribe,
      language: "fr",
      response_format: "verbose_json",
      timestamp_granularities: ["word"],
    });

    const words: WordTiming[] = (transcription.words ?? []).map((w) => ({
      word: w.word.trim(),
      start: w.start,
      end: w.end,
    }));

    if (!transcription.text?.trim() || words.length === 0) {
      return { ok: false, error: "transcribe_failed" };
    }

    return {
      ok: true,
      text: transcription.text,
      words,
      durationSec: Math.round(
        transcription.duration ?? words[words.length - 1].end,
      ),
    };
  } catch {
    return { ok: false, error: "transcribe_failed" };
  }
}
