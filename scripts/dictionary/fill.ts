/**
 * AI-fill dictionary entries that have none yet (real-time calls).
 *
 *   npm run dict:fill -- --pilot 50    # spread across TCF levels; writes data/dictionary/pilot.md
 *   npm run dict:fill -- --limit 200   # the next 200 unfilled entries
 *
 * Failed lemmas are logged and stay unfilled, so a re-run picks them up.
 * Prints token usage and the projected cost of filling everything left.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { mkdirSync, writeFileSync } from "fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, isNull, sql } from "drizzle-orm";

import * as schema from "../../src/lib/db/schema";
import { getChatAI, MODELS, REASONING } from "../../src/lib/ai/client";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { buildFillMessages, parseFill, pickPilot } from "../../src/lib/dictionary/ai-fill";
import type { DictAiExtras } from "../../src/lib/dictionary/types";

const PRICE_IN = 0.3 / 1_000_000;
const PRICE_OUT = 1.2 / 1_000_000;
const CONCURRENCY = 5;
/** Output cap per entry: a full answer is ~300 tokens; this bounds a runaway answer's cost. */
const MAX_TOKENS = 900;

// Structured-output shape for the API (no min/max: strict JSON schema rejects them);
// parseFill applies the real limits.
const PairFormat = z.object({ fr: z.string(), en: z.string().nullable() });
const AnswerFormat = z.object({
  mainSense: z.number().int(),
  examples: z.array(PairFormat),
  collocations: z.array(PairFormat),
  synonyms: z.array(z.string()),
});

function flag(name: string): number | null {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : null;
}

async function main() {
  const pilot = flag("--pilot");
  const limit = flag("--limit");
  if (!pilot && !limit) throw new Error("Pass --pilot N or --limit N.");

  const client = postgres(process.env.DATABASE_URL!, { max: CONCURRENCY });
  const db = drizzle(client, { schema });
  const t = schema.dictionaryEntries;
  try {
    const unfilled = and(isNull(t.aiFilledAt), eq(t.source, "wiktionary"));
    const rows = await db
      .select({ id: t.id, lemma: t.lemma, pos: t.pos, gender: t.gender, ipa: t.ipa, senses: t.senses, tcfFirstLevel: t.tcfFirstLevel, tcfQuestionCount: t.tcfQuestionCount })
      .from(t)
      .where(unfilled)
      .orderBy(sql`${t.tcfQuestionCount} desc`, t.lemma);
    const batch = pilot ? pickPilot(rows, pilot) : rows.slice(0, limit!);
    console.log(`${rows.length} entries unfilled; filling ${batch.length} with ${MODELS.enrich}`);

    const ai = await getChatAI(null);
    let promptTokens = 0;
    let completionTokens = 0;
    let succeeded = 0;
    const failed: string[] = [];
    const results = new Map<string, DictAiExtras>();
    const queue = [...batch];
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        for (let row = queue.shift(); row; row = queue.shift()) {
          try {
            const completion = await ai.chat.completions.create({
              model: MODELS.enrich,
              ...REASONING,
              messages: buildFillMessages(row),
              response_format: zodResponseFormat(AnswerFormat, "dictionary_extras"),
              max_tokens: MAX_TOKENS,
              temperature: 0.4,
            });
            promptTokens += completion.usage?.prompt_tokens ?? 0;
            completionTokens += completion.usage?.completion_tokens ?? 0;
            const extras = parseFill(completion.choices[0]?.message.content ?? "", row.senses.length);
            if (!extras) throw new Error("invalid answer");
            await db.update(t).set({ aiExtras: extras, aiModel: MODELS.enrich, aiFilledAt: new Date(), updatedAt: new Date() }).where(eq(t.id, row.id));
            results.set(row.id, extras);
            succeeded++;
          } catch (err) {
            failed.push(`${row.lemma} (${row.pos}): ${err instanceof Error ? err.message : String(err)}`);
          }
        }
      }),
    );

    const remaining = rows.length - succeeded;
    const perEntry = succeeded > 0 ? (promptTokens * PRICE_IN + completionTokens * PRICE_OUT) / (succeeded + failed.length) : 0;
    console.log(`processed ${batch.length} / succeeded ${succeeded} / failed ${failed.length}`);
    for (const f of failed) console.log(`  failed: ${f}`);
    console.log(`tokens: ${promptTokens} prompt, ${completionTokens} completion → $${(promptTokens * PRICE_IN + completionTokens * PRICE_OUT).toFixed(4)}`);
    console.log(`projection for the ${remaining} entries left: $${(perEntry * remaining).toFixed(2)} real-time, $${((perEntry * remaining) / 2).toFixed(2)} batch`);

    if (pilot) {
      mkdirSync("data/dictionary", { recursive: true });
      const md = batch
        .filter((r) => results.has(r.id))
        .map((r) => {
          const x = results.get(r.id)!;
          const pair = (p: { fr: string; en: string | null }) => `${p.fr}${p.en ? ` — ${p.en}` : ""}`;
          return [
            `## ${r.lemma} · ${r.pos}${r.gender ? ` · ${r.gender}` : ""} ${r.ipa ?? ""}`,
            `TCF: first seen ${r.tcfFirstLevel ?? "—"} · ${r.tcfQuestionCount} questions`,
            `Wiktionary senses: ${r.senses.slice(0, 3).map((s, i) => `${i}. ${s.gloss}`).join(" | ")}`,
            `Sense order: ${x.senseOrder.join(", ")}`,
            `Examples:\n${x.examples.map((p) => `- ${pair(p)}`).join("\n")}`,
            `Collocations:\n${x.collocations.map((p) => `- ${pair(p)}`).join("\n") || "- (none)"}`,
            `Synonyms: ${x.synonyms.join(", ") || "(none)"}`,
          ].join("\n");
        })
        .join("\n\n");
      writeFileSync("data/dictionary/pilot.md", `# Dictionary pilot (${succeeded} entries)\n\n${md}\n`);
      console.log("Wrote data/dictionary/pilot.md");
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
