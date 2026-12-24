import "server-only";

import { inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { dictionaryEntries } from "@/lib/db/schema";

export type Pronunciation = { text: string; ipa: string | null; recording: string | null };

/** Human recordings for dictionary words. Anything else, such as a sentence, has none and is read by the device's voice. */
export async function loadPronunciations(texts: string[]): Promise<Pronunciation[]> {
  const unique = [...new Set(texts.map((t) => t.trim()).filter(Boolean))];
  if (unique.length === 0) return [];
  const rows = await db
    .select({ lemma: dictionaryEntries.lemma, ipa: dictionaryEntries.ipa, audio: dictionaryEntries.audio })
    .from(dictionaryEntries)
    .where(inArray(dictionaryEntries.lemma, [...new Set(unique.flatMap((t) => [t, t.toLowerCase()]))]));
  return unique.map((text) => {
    const entries = rows.filter((r) => r.lemma === text || r.lemma === text.toLowerCase());
    const entry = entries.find((r) => r.audio.length > 0) ?? entries[0];
    return { text, ipa: entry?.ipa ?? null, recording: entry?.audio[0]?.url ?? null };
  });
}

export const PRONUNCIATION_CARD_URI = "ui://sundew/pronunciation.html";
/** MCP Apps: how Claude recognises an interactive card. */
export const CARD_MIME_TYPE = "text/html;profile=mcp-app";
/** Where the dictionary's recordings are hosted; the card may load nothing else. */
export const RECORDINGS_ORIGIN = "https://upload.wikimedia.org";

/**
 * The card Claude shows in the chat, in its own sandboxed frame. It talks to Claude with the
 * MCP Apps messages (protocol 2026-01-26) and gets its words from the tool's structured result.
 * Colours are the site's own; they are repeated here because the frame cannot load its styles.
 */
export const PRONUNCIATION_CARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pronunciation</title>
<style>
  :root { color-scheme: light dark; --ink: light-dark(#15294f, #eef1f7); --muted: light-dark(#5f697a, #a9b2c3); --line: light-dark(#eae8e1, #3a4256); --accent: light-dark(#1e469e, #a9c1f7); --soft: light-dark(#eef3fc, #26324c); }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 4px 14px; background: transparent; color: var(--ink); font: 15px/1.4 system-ui, sans-serif; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { display: flex; align-items: center; gap: 12px; padding: 8px 0; }
  li + li { border-top: 1px solid var(--line); }
  .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .word { font: 600 18px/1.3 Georgia, serif; }
  .ipa, .note { color: var(--muted); font-size: 13px; }
  button { min-height: 44px; border: 0; border-radius: 999px; font: 600 14px system-ui, sans-serif; cursor: pointer; }
  .play { width: 44px; flex: none; background: var(--soft); color: var(--accent); }
  .slow { padding: 0 14px; background: transparent; color: var(--muted); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
</head>
<body>
<ul id="words"></ul>
<script>
  const list = document.getElementById("words");
  let active = null;

  function stop() {
    if (active) active.pause();
    active = null;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }

  /** The device's own French voice. Without one, say so: another language's voice would teach it wrong. */
  function speak(text, slow, note) {
    const voices = ("speechSynthesis" in window ? speechSynthesis.getVoices() : []).filter((v) => v.lang.toLowerCase().startsWith("fr"));
    const voice = voices.find((v) => v.lang.toLowerCase() === "fr-fr") || voices[0];
    if (!voice) { note.textContent = "No sound available on this device"; return; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = slow ? 0.7 : 1;
    speechSynthesis.speak(utterance);
  }

  function play(item, slow, note) {
    stop();
    note.textContent = "";
    if (!item.recording) { speak(item.text, slow, note); return; }
    const audio = new Audio(item.recording);
    active = audio;
    audio.playbackRate = slow ? 0.7 : 1;
    // Stopped by another click: leave it. Anything else means the recording did not load.
    audio.play().catch(() => { if (active === audio) { active = null; speak(item.text, slow, note); } });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function render(items) {
    list.replaceChildren(...items.map((item) => {
      const text = element("div", "text", "");
      const word = element("div", "word", item.text);
      word.lang = "fr";
      const note = element("div", "note", "");
      note.setAttribute("role", "status");
      text.append(word, ...(item.ipa ? [element("div", "ipa", item.ipa)] : []), note);
      const button = (className, label, name, slow) => {
        const node = element("button", className, label);
        node.type = "button";
        node.setAttribute("aria-label", name + " " + item.text);
        node.addEventListener("click", () => play(item, slow, note));
        return node;
      };
      const row = document.createElement("li");
      row.append(button("play", "\\u25B6\\uFE0E", "Play", false), text, button("slow", "Slow", "Play slowly", true));
      return row;
    }));
  }

  const send = (message) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const applyContext = (context) => {
    if (context && context.theme) document.documentElement.style.colorScheme = context.theme;
  };

  window.addEventListener("message", (event) => {
    const message = event.data;
    if (event.source !== parent || !message || message.jsonrpc !== "2.0") return;
    if (message.id === 1 && message.result) {
      applyContext(message.result.hostContext);
      send({ method: "ui/notifications/initialized", params: {} });
      new ResizeObserver(() => {
        send({ method: "ui/notifications/size-changed", params: { height: Math.ceil(document.body.getBoundingClientRect().height) } });
      }).observe(document.body);
    } else if (message.method === "ui/notifications/tool-result") {
      const result = message.params.structuredContent;
      render(result && result.items ? result.items : []);
    } else if (message.method === "ui/notifications/host-context-changed") {
      applyContext(message.params);
    } else if (message.method && message.id !== undefined) {
      send({ id: message.id, result: {} });
    }
  });
  // Some browsers load the voices only after the first request.
  if ("speechSynthesis" in window) speechSynthesis.getVoices();
  send({ id: 1, method: "ui/initialize", params: { appInfo: { name: "sundew-pronunciation", version: "1.0.0" }, appCapabilities: {}, protocolVersion: "2026-01-26" } });
</script>
</body>
</html>`;
