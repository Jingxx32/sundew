"use client";

import { useSyncExternalStore } from "react";

function noopSubscribe() {
  return () => {};
}
const getTtsSnapshot = () => typeof window !== "undefined";
const getTtsServerSnapshot = () => false;

/** True once hydrated on the client; false during SSR. Uses browser TTS with /api/tts fallback. */
export function useTtsSupported(): boolean {
  return useSyncExternalStore(noopSubscribe, getTtsSnapshot, getTtsServerSnapshot);
}

/** Kept in module scope so Chromium/WebKit do not GC active playback before it completes. */
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudio: HTMLAudioElement | null = null;
let pendingSpeakTimer: number | null = null;
let fallbackToServer = false;

function stopActiveAudio(): void {
  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel();
  }
  activeUtterance = null;
}

function playServerTts(text: string, rate: number): void {
  const params = new URLSearchParams({ text, rate: rate.toFixed(2) });
  const audio = new Audio(`/api/tts?${params.toString()}`);
  activeAudio = audio;
  audio.onended = () => {
    if (activeAudio === audio) activeAudio = null;
  };
  audio.onerror = () => {
    if (activeAudio === audio) activeAudio = null;
  };
  audio.play().catch(() => {
    if (activeAudio === audio) activeAudio = null;
  });
}

function pickFrenchVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const voices = synth.getVoices();
  if (voices.length === 0) return null;
  const frExact = voices.filter((v) => v.lang.toLowerCase() === "fr-fr");
  const frAny = voices.filter((v) => v.lang.toLowerCase().startsWith("fr"));
  const pool = frExact.length > 0 ? frExact : frAny;
  if (pool.length === 0) return null;
  return pool.find((v) => v.default) ?? pool.find((v) => v.localService) ?? pool[0] ?? null;
}

/** Read French text aloud, cutting off anything still speaking. Falls back to /api/tts if browser speechSynthesis lacks a French voice or fails. */
export function speakFrench(text: string, rate = 1): void {
  const cleaned = text.trim();
  if (!cleaned || typeof window === "undefined") return;

  stopActiveAudio();

  if (!("speechSynthesis" in window) || fallbackToServer) {
    playServerTts(cleaned, rate);
    return;
  }

  const synth = window.speechSynthesis;
  const voice = pickFrenchVoice(synth);
  if (!voice) {
    fallbackToServer = true;
    playServerTts(cleaned, rate);
    return;
  }

  const start = () => {
    const u = new SpeechSynthesisUtterance(cleaned);
    u.lang = "fr-FR";
    u.rate = rate;
    u.voice = voice;
    activeUtterance = u;
    let started = false;
    const watchdog = window.setTimeout(() => {
      if (!started && activeUtterance === u) {
        fallbackToServer = true;
        synth.cancel();
        activeUtterance = null;
        playServerTts(cleaned, rate);
      }
    }, 600);
    u.onstart = () => {
      started = true;
      window.clearTimeout(watchdog);
    };
    u.onend = () => {
      window.clearTimeout(watchdog);
      if (activeUtterance === u) activeUtterance = null;
    };
    u.onerror = (event) => {
      window.clearTimeout(watchdog);
      if (event.error === "interrupted" || event.error === "canceled") {
        if (activeUtterance === u) activeUtterance = null;
        return;
      }
      if (activeUtterance === u) {
        activeUtterance = null;
        fallbackToServer = true;
        playServerTts(cleaned, rate);
      }
    };
    if (synth.paused) synth.resume();
    synth.speak(u);
  };

  start();
}
