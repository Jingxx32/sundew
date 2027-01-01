/**
 * Run writing feedback on one split of the golden dataset and save what the model said, one
 * JSON line per case and run. It does not score anything: scoring reads this file together
 * with `datasets/golden_v1.jsonl`. Calls OpenAI (one feedback call per case per run).
 *
 *   npm run evals:run -- --split dev --label baseline
 *   npm run evals:run -- --split dev --label try --runs 1
 *
 * With --replay, the saved answers of an earlier run go through the current code again. That
 * shows what a change in our code does, with no API calls and the same model answers.
 *
 *   npm run evals:run -- --split dev --label narrowed --replay baseline
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { config } from "dotenv";
import type { FeedbackResult } from "../../src/lib/ai/feedback";
import { locateErrorSpan } from "../../src/lib/feedback/error-span";
import { narrowToChange } from "../../src/lib/feedback/narrow-error";
import type { EvalSplit, GoldenEvalCase } from "./build-golden";

type Span = { start: number; end: number };

export type Grade = (c: GoldenEvalCase) => Promise<Pick<FeedbackResult, "errors">>;

export type RunRow = {
  caseId: string;
  split: EvalSplit;
  run: number;
  latencyMs: number;
  /** Why the call failed; null when it worked. A failed call is not the same as "no errors found". */
  failure: string | null;
  errors: {
    /** What the learner sees, after `narrowToChange`. */
    original: string;
    correction: string;
    category: string;
    subcategory: string;
    ruleId: string | null;
    /** Offsets exactly as the model gave them. */
    llmSpan: Span;
    /** The model's own quote and correction, and where the quote really is. */
    quote: { original: string; correction: string; span: Span | null };
    /** Offsets the app highlights; null when the quote is not in the text. */
    locatedSpan: Span | null;
  }[];
};

const CONCURRENCY = 4;
const DEFAULT_RUNS = 3;

/** Cut a located quote to the part that changes, as the app does before it saves an error. */
export function shownError(quote: RunRow["errors"][number]["quote"]) {
  if (!quote.span) return { original: quote.original, correction: quote.correction, quote, locatedSpan: null };
  const { original, correction, offset } = narrowToChange(quote.original, quote.correction);
  const start = quote.span.start + offset;
  return { original, correction, quote, locatedSpan: { start, end: start + original.length } };
}

async function runCase(c: GoldenEvalCase, run: number, grade: Grade): Promise<RunRow> {
  const startedAt = Date.now();
  const row = (failure: string | null, errors: RunRow["errors"]): RunRow => ({
    caseId: c.id,
    split: c.split,
    run,
    latencyMs: Date.now() - startedAt,
    failure,
    errors,
  });
  try {
    const { errors } = await grade(c);
    return row(
      null,
      errors.map((e) => ({
        ...shownError({
          original: e.original,
          correction: e.correction,
          span: locateErrorSpan(c.contentFr, e.original, e.span.start, e.span.end, e.trigger_context),
        }),
        category: e.category,
        subcategory: e.subcategory,
        ruleId: e.rule_id,
        llmSpan: e.span,
      })),
    );
  } catch (err) {
    return row(err instanceof Error ? err.message : String(err), []);
  }
}

export async function runCases(
  cases: GoldenEvalCase[],
  grade: Grade,
  { runs, concurrency }: { runs: number; concurrency: number },
): Promise<RunRow[]> {
  const jobs = Array.from({ length: runs }, (_, i) => cases.map((c) => ({ c, run: i + 1 }))).flat();
  const rows = new Array<RunRow>(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next++;
      rows[index] = await runCase(jobs[index].c, jobs[index].run, grade);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return rows;
}

/** Runs saved before `quote` was added hold the model's quote in the top-level fields. */
export function replayRow<T extends RunRow>(row: T): T {
  return {
    ...row,
    errors: row.errors.map((e) => ({
      ...e,
      ...shownError(e.quote ?? { original: e.original, correction: e.correction, span: e.locatedSpan }),
    })),
  };
}

export function parseRunArgs(argv: string[]): {
  split: EvalSplit;
  label: string;
  runs: number;
  replay: string | null;
} {
  const { values } = parseArgs({
    args: argv,
    options: {
      split: { type: "string" },
      label: { type: "string" },
      runs: { type: "string" },
      replay: { type: "string" },
    },
  });
  const { split, label } = values;
  if (split !== "dev" && split !== "test") throw new Error("--split must be dev or test");
  if (!label || !/^[\w-]+$/.test(label)) {
    throw new Error("--label is required: letters, digits, - and _ only, for example baseline");
  }
  const runs = Number(values.runs ?? DEFAULT_RUNS);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a whole number, 1 or more");
  const replay = values.replay ?? null;
  if (replay !== null && !/^[\w-]+$/.test(replay)) throw new Error("--replay must be the label of a saved run");
  return { split, label, runs, replay };
}

/** The commit the prompt came from, so a before/after table can say what changed. */
function promptCommit(): string {
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
  return git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain", "--", "src/lib") ? "-dirty" : "");
}

async function main() {
  const { split, label, runs, replay } = parseRunArgs(process.argv.slice(2));
  const runPath = (name: string) => path.join(__dirname, "results", "runs", `${name}.${split}.jsonl`);
  const outPath = runPath(label);
  if (existsSync(outPath)) {
    throw new Error(`${outPath} already exists. Pick another --label, so earlier numbers are kept.`);
  }

  if (replay) {
    const saved = readFileSync(runPath(replay), "utf8").trim().split("\n");
    const rows = saved.map((line) => ({ ...replayRow(JSON.parse(line)), label, replayOf: replay }));
    writeFileSync(outPath, rows.map((r) => JSON.stringify(r) + "\n").join(""), "utf8");
    console.log(`Replayed ${rows.length} saved answers from ${replay} to ${outPath}`);
    return;
  }

  // The model names are read when the AI client loads, so load it after the env files.
  config({ path: [".env.local", ".env"], quiet: true });
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set.");
  const { MODELS } = await import("../../src/lib/ai/client");
  const { generateFeedback } = await import("../../src/lib/ai/feedback");

  const cases = readFileSync(path.join(__dirname, "datasets", "golden_v1.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as GoldenEvalCase)
    .filter((c) => c.split === split);
  const commit = promptCommit();

  console.log(`${split}: ${cases.length} cases × ${runs} runs with ${MODELS.feedback} at ${commit}`);
  const rows = await runCases(cases, (c) => generateFeedback(c.taskPrompt, [], [], c.level, c.contentFr), {
    runs,
    concurrency: CONCURRENCY,
  });

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(
    outPath,
    rows.map((r) => JSON.stringify({ label, model: MODELS.feedback, commit, ...r }) + "\n").join(""),
    "utf8",
  );
  const failed = rows.filter((r) => r.failure !== null);
  console.log(`Saved ${rows.length} rows to ${outPath} · failed calls ${failed.length}`);
  if (failed.length > 0) {
    console.error(`First failure: ${failed[0].failure}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
