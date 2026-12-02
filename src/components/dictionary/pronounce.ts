import { speakFrench } from "@/hooks/use-speech";

/** Plays a Wiktionary recording, falling back to the browser's French voice when it fails. */
export function playRecording(url: string, fallbackText: string): void {
  new Audio(url).play().catch(() => speakFrench(fallbackText));
}
