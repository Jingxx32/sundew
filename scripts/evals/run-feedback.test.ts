import assert from "node:assert/strict";
import test from "node:test";
import { buildGoldenCase } from "./build-golden";
import { parseRunArgs, replayRow, runCases, type Grade } from "./run-feedback";

const goldenCase = (id: string, cleanFr = "Nous allons à Lyon, puis à Nice.") =>
  buildGoldenCase({ id, split: "dev", level: "B1", taskPrompt: "Say where you go.", cleanFr, injections: [] });

const gradedError = (original: string, start: number, end: number) => ({
  original,
  span: { start, end },
  correction: "en",
  category: "Prepositions",
  subcategory: "place_preposition",
  rule_id: "place_preposition",
  trigger_context: null,
  explanation_en: "",
  fr_examples: [],
  micro_drill: null,
});

const noErrors: Grade = async () => ({ errors: [] });

test("grades every case once per run, in run then case order", async () => {
  const rows = await runCases([goldenCase("a"), goldenCase("b")], noErrors, { runs: 2, concurrency: 3 });
  assert.deepEqual(rows.map((r) => `${r.run}:${r.caseId}`), ["1:a", "1:b", "2:a", "2:b"]);
});

test("keeps the model's own span next to the span the app would highlight", async () => {
  const grade: Grade = async () => ({ errors: [gradedError("Nice", 0, 4)] });
  const [row] = await runCases([goldenCase("a")], grade, { runs: 1, concurrency: 1 });
  assert.deepEqual(row.errors[0].llmSpan, { start: 0, end: 4 });
  assert.deepEqual(row.errors[0].locatedSpan, { start: 27, end: 31 });
});

test("a quote that is not in the text has no located span", async () => {
  const grade: Grade = async () => ({ errors: [gradedError("Paris", 0, 5)] });
  const [row] = await runCases([goldenCase("a")], grade, { runs: 1, concurrency: 1 });
  assert.equal(row.errors[0].locatedSpan, null);
});

test("a failed call is recorded and the other cases still run", async () => {
  const grade: Grade = async (c) => {
    if (c.id === "a") throw new Error("500 from the model");
    return { errors: [] };
  };
  const rows = await runCases([goldenCase("a"), goldenCase("b")], grade, { runs: 1, concurrency: 1 });
  assert.deepEqual(rows.map((r) => r.failure), ["500 from the model", null]);
});

test("never has more calls in flight than the concurrency limit", async () => {
  let inFlight = 0;
  let peak = 0;
  const grade: Grade = async () => {
    peak = Math.max(peak, ++inFlight);
    await new Promise((resolve) => setImmediate(resolve));
    inFlight--;
    return { errors: [] };
  };
  await runCases(["a", "b", "c", "d", "e"].map((id) => goldenCase(id)), grade, { runs: 1, concurrency: 2 });
  assert.equal(peak, 2);
});

test("reads split and label, and runs 3 times unless told otherwise", () => {
  assert.deepEqual(parseRunArgs(["--split", "dev", "--label", "baseline"]), {
    split: "dev",
    label: "baseline",
    runs: 3, replay: null
  });
  assert.equal(parseRunArgs(["--split", "test", "--label", "after", "--runs", "1"]).runs, 1);
});

test("refuses an unknown split, a missing label and a bad run count", () => {
  assert.throws(() => parseRunArgs(["--split", "all", "--label", "x"]), /--split/);
  assert.throws(() => parseRunArgs(["--split", "dev"]), /--label/);
  assert.throws(() => parseRunArgs(["--split", "dev", "--label", "../x"]), /--label/);
  assert.throws(() => parseRunArgs(["--split", "dev", "--label", "x", "--runs", "0"]), /--runs/);
});

test("saves what the learner sees next to the model's own quote", async () => {
  const wide = { ...gradedError("puis à Nice", 0, 11), correction: "puis en Nice" };
  const [row] = await runCases([goldenCase("a")], async () => ({ errors: [wide] }), { runs: 1, concurrency: 1 });
  const [e] = row.errors;
  assert.deepEqual([e.original, e.correction, e.locatedSpan], ["à", "en", { start: 25, end: 26 }]);
  assert.deepEqual(e.quote, { original: "puis à Nice", correction: "puis en Nice", span: { start: 20, end: 31 } });
});

test("replaying a saved run gives the same rows as running it now", async () => {
  const wide = { ...gradedError("puis à Nice", 0, 11), correction: "puis en Nice" };
  const [row] = await runCases([goldenCase("a")], async () => ({ errors: [wide] }), { runs: 1, concurrency: 1 });
  assert.deepEqual(replayRow(row), row);
  const { quote, ...rest } = row.errors[0];
  const old = { ...rest, original: quote.original, correction: quote.correction, locatedSpan: quote.span };
  assert.deepEqual(replayRow({ ...row, errors: [old as never] }), row);
});
