import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { getOpenAI } from "@/lib/ai/client";

export const runtime = "nodejs";

const MAX_TEXT_LENGTH = 300;
const MAX_CACHE_ENTRIES = 200;

const audioCache = new Map<string, Buffer>();

function getCachedAudio(key: string): Buffer | undefined {
  const hit = audioCache.get(key);
  if (!hit) return undefined;
  // Refresh insertion order for simple LRU eviction.
  audioCache.delete(key);
  audioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, data: Buffer): void {
  if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = audioCache.keys().next().value;
    if (oldest !== undefined) audioCache.delete(oldest);
  }
  audioCache.set(key, data);
}

export async function GET(request: NextRequest) {
  await requireUser();

  const rawText = request.nextUrl.searchParams.get("text") ?? "";
  const text = rawText.trim().slice(0, MAX_TEXT_LENGTH);
  if (!text) {
    return NextResponse.json({ error: "Missing text." }, { status: 400 });
  }

  const rawRate = Number(request.nextUrl.searchParams.get("rate") ?? "1");
  const speed = Number.isFinite(rawRate) ? Math.min(Math.max(rawRate, 0.5), 1.5) : 1;
  const cacheKey = `${speed.toFixed(2)}:${text}`;

  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return new NextResponse(new Uint8Array(cached), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=604800, immutable",
      },
    });
  }

  try {
    const openai = await getOpenAI("lookup");
    const speech = await openai.audio.speech.create(
      {
        model: "tts-1",
        voice: "alloy",
        input: text,
        speed,
        response_format: "mp3",
      },
      { timeout: 15_000, maxRetries: 0 },
    );
    const audio = Buffer.from(await speech.arrayBuffer());
    setCachedAudio(cacheKey, audio);

    return new NextResponse(new Uint8Array(audio), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=604800, immutable",
      },
    });
  } catch (error) {
    console.error("TTS synthesis failed", error);
    return NextResponse.json({ error: "Audio unavailable." }, { status: 502 });
  }
}
