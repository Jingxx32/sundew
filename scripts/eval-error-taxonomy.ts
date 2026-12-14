/**
 * Labelling eval for the writing-error taxonomy. Each case is a French sentence with one
 * known error; the script runs writing feedback on it and counts how often the model puts
 * that error in the intended leaf. Calls Nebius (one feedback call per case).
 * Cases whose id starts with "held-" use errors that are not examples in the prompt's
 * leaf rules; their own summary line shows how the rules generalise.
 *
 *   npx tsx scripts/eval-error-taxonomy.ts
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { readFileSync } from "node:fs";
import path from "node:path";
import { generateFeedback } from "../src/lib/ai/feedback";

type Case = { id: string; text: string; wrong: string; expect: string; legacy: string | null };
type Outcome = "hit" | "wrong" | "missed" | "failed";

const CONCURRENCY = 4;

const norm = (s: string) => s.normalize("NFC").toLowerCase().trim();

async function grade(c: Case): Promise<{ outcome: Outcome; line?: string }> {
  try {
    const { errors } = await generateFeedback("Free writing practice.", [], [], "B1", c.text);
    const wrong = norm(c.wrong);
    const overlaps = (original: string) => {
      const o = norm(original);
      return o.length > 0 && (o.includes(wrong) || wrong.includes(o));
    };
    const match = errors.find((e) => norm(e.original) === wrong) ?? errors.find((e) => overlaps(e.original));
    if (!match) return { outcome: "missed", line: `${c.id} not flagged` };
    if (match.subcategory === c.expect || (c.legacy !== null && match.subcategory === c.legacy)) return { outcome: "hit" };
    return { outcome: "wrong", line: `${c.id} expected ${c.expect} got ${match.subcategory}` };
  } catch (err) {
    return { outcome: "failed", line: `${c.id} failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

async function main() {
  const file = path.join(process.cwd(), "scripts", "eval-error-taxonomy.cases.json");
  const cases = JSON.parse(readFileSync(file, "utf8")) as Case[];
  const outcomes = new Map<string, Outcome>();
  let next = 0;
  const worker = async () => {
    while (next < cases.length) {
      const c = cases[next++];
      const result = await grade(c);
      outcomes.set(c.id, result.outcome);
      if (result.line) console.log(result.line);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const summary = (label: string, subset: Case[]) => {
    const n = (o: Outcome) => subset.filter((c) => outcomes.get(c.id) === o).length;
    console.log(
      `${label}hit ${n("hit")} · wrong leaf ${n("wrong")} · not flagged ${n("missed")} · failed ${n("failed")} · of ${subset.length}`,
    );
  };
  summary("", cases);
  const held = cases.filter((c) => c.id.startsWith("held-"));
  if (held.length > 0) summary("held-out: ", held);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
