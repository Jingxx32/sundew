/** Reads French text aloud with the browser's speech synthesis (no network, no cost). */
export function pronounce(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "fr-FR";
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}

/** Plays a recording URL, falling back to speech synthesis when it fails. */
export function playRecording(url: string, fallbackText: string): void {
  const audio = new Audio(url);
  audio.play().catch(() => pronounce(fallbackText));
}
