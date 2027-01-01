import assert from "node:assert/strict";
import test from "node:test";
import { batchRequestLine, readBatchResultLine } from "./batch";

const entry = {
  id: "11111111-1111-1111-1111-111111111111",
  lemma: "déguster",
  pos: "verb",
  gender: null,
  senses: [{ gloss: "to taste", tags: [], examples: [], synonyms: [] }],
};

test("a request line targets chat completions with the fill prompt and the entry id", () => {
  const line = JSON.parse(batchRequestLine(entry, "model-x"));
  assert.equal(line.custom_id, entry.id);
  assert.equal(line.method, "POST");
  assert.equal(line.url, "/v1/chat/completions");
  assert.equal(line.body.model, "model-x");
  assert.match(line.body.messages[1].content, /to taste/);
  assert.equal(line.body.response_format.type, "json_schema");
  assert.ok(line.body.max_completion_tokens > 0);
});

test("a successful result line yields the id, content and usage", () => {
  const raw = JSON.stringify({
    custom_id: entry.id,
    response: { status_code: 200, body: { choices: [{ message: { content: "{\"a\":1}" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } } },
    error: null,
  });
  assert.deepEqual(readBatchResultLine(raw), { id: entry.id, content: "{\"a\":1}", promptTokens: 10, completionTokens: 5 });
});

test("an errored result line yields the id and the error", () => {
  const raw = JSON.stringify({ custom_id: entry.id, response: null, error: { message: "rate limited" } });
  assert.deepEqual(readBatchResultLine(raw), { id: entry.id, error: "rate limited" });
  const bad = JSON.stringify({ custom_id: entry.id, response: { status_code: 500, body: { error: { message: "boom" } } } });
  assert.deepEqual(readBatchResultLine(bad), { id: entry.id, error: "boom" });
});
