import assert from "node:assert/strict";
import test from "node:test";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { meterGuestClient } from "./client";

function makeReserveTracker() {
  const reservations: number[] = [];
  const settlements: number[] = [];
  const reserveSpend = async (reserveMicrodollars: number) => {
    reservations.push(reserveMicrodollars);
    return {
      async settle(actualMicrodollars: number) {
        settlements.push(actualMicrodollars);
      },
    };
  };
  return { reservations, settlements, reserveSpend };
}

test("meterGuestClient preserves `this` on chat.completions.create (non-streaming)", async () => {
  const { reservations, settlements, reserveSpend } = makeReserveTracker();
  const base = new OpenAI({
    apiKey: "test-key",
    fetch: async () =>
      new Response(
        JSON.stringify({
          id: "chatcmpl-1",
          object: "chat.completion",
          created: 1,
          model: "moonshotai/Kimi-K3.1-Pro",
          choices: [{ index: 0, message: { role: "assistant", content: "Bonjour" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 1000, completion_tokens: 400, total_tokens: 1400 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });

  const client = meterGuestClient(base, "tutor", reserveSpend);
  const res = await client.chat.completions.create({
    model: "moonshotai/Kimi-K3.1-Pro",
    messages: [{ role: "user", content: "hi" }],
  });

  assert.equal(res.choices[0]?.message.content, "Bonjour");
  assert.equal(reservations.length, 1);
  assert.deepEqual(settlements, [6000]);
});

test("meterGuestClient preserves `this` on chat.completions.create (streaming)", async () => {
  const { reservations, settlements, reserveSpend } = makeReserveTracker();
  const captured: { body: Record<string, unknown> | null } = { body: null };
  const sse = [
    `data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", created: 1, model: "moonshotai/Kimi-K3.1-Pro", choices: [{ index: 0, delta: { content: "Salut" }, finish_reason: null }] })}\n\n`,
    `data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", created: 1, model: "moonshotai/Kimi-K3.1-Pro", choices: [], usage: { prompt_tokens: 500, completion_tokens: 100, total_tokens: 600 } })}\n\n`,
    "data: [DONE]\n\n",
  ].join("");

  const base = new OpenAI({
    apiKey: "test-key",
    fetch: async (_url, init) => {
      captured.body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    },
  });

  const client = meterGuestClient(base, "tutor", reserveSpend);
  const stream = await client.chat.completions.create({
    model: "moonshotai/Kimi-K3.1-Pro",
    messages: [{ role: "user", content: "hi" }],
    stream: true,
  });

  let text = "";
  for await (const chunk of stream) {
    text += chunk.choices[0]?.delta?.content ?? "";
  }

  assert.equal(text, "Salut");
  assert.deepEqual(captured.body?.stream_options, { include_usage: true });
  assert.equal(reservations.length, 1);
  // 500 * 2 + 100 * 10 = 2000 microdollars
  assert.deepEqual(settlements, [2000]);
});

test("meterGuestClient preserves `this` on chat.completions.parse without double reserving", async () => {
  const { reservations, settlements, reserveSpend } = makeReserveTracker();
  const base = new OpenAI({
    apiKey: "test-key",
    fetch: async () =>
      new Response(
        JSON.stringify({
          id: "chatcmpl-2",
          object: "chat.completion",
          created: 1,
          model: "moonshotai/Kimi-K3.1-Pro",
          choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify({ word: "table" }) }, finish_reason: "stop" }],
          usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  });

  const client = meterGuestClient(base, "tutor", reserveSpend);
  const parsed = await client.chat.completions.parse({
    model: "moonshotai/Kimi-K3.1-Pro",
    messages: [{ role: "user", content: "hi" }],
    response_format: zodResponseFormat(z.object({ word: z.string() }), "test_word"),
  });

  assert.deepEqual(parsed.choices[0]?.message.parsed, { word: "table" });
  assert.equal(reservations.length, 1);
  assert.deepEqual(settlements, [700]);
});

test("meterGuestClient preserves `this` on audio.speech.create and audio.transcriptions.create", async () => {
  const { reservations, settlements, reserveSpend } = makeReserveTracker();
  const base = new OpenAI({
    apiKey: "test-key",
    fetch: async (url) => {
      if (String(url).includes("/audio/speech")) {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "Content-Type": "application/octet-stream" },
        });
      }
      return new Response(JSON.stringify({ text: "bonjour", duration: 10 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  const client = meterGuestClient(base, "generate", reserveSpend);
  const speechRes = await client.audio.speech.create({
    model: "tts-1",
    voice: "alloy",
    input: "Bonjour tout le monde",
  });
  assert.equal((await speechRes.arrayBuffer()).byteLength, 3);

  const file = new File([new Uint8Array(12000)], "clip.webm", { type: "audio/webm" });
  const transcription = await client.audio.transcriptions.create({
    model: "whisper-1",
    file,
  });
  assert.equal(transcription.text, "bonjour");
  assert.equal(reservations.length, 2);
  assert.equal(settlements.length, 2);
  assert.ok(settlements.every((s) => s > 0));
});

test("meterGuestClient refunds reservation when upstream request fails", async () => {
  const { reservations, settlements, reserveSpend } = makeReserveTracker();
  const base = new OpenAI({
    apiKey: "test-key",
    maxRetries: 0,
    fetch: async () => new Response(JSON.stringify({ error: { message: "bad" } }), { status: 500 }),
  });

  const client = meterGuestClient(base, "tutor", reserveSpend);
  await assert.rejects(
    () =>
      client.chat.completions.create({
        model: "moonshotai/Kimi-K3.1-Pro",
        messages: [{ role: "user", content: "hi" }],
      }),
  );

  assert.equal(reservations.length, 1);
  assert.deepEqual(settlements, [0]);
});
