/**
 * AI-fill every unfilled dictionary entry through Nebius batch inference (half price,
 * results within 24 h).
 *
 *   npm run dict:fill-batch -- submit     # uploads request files, saves batch ids to data/dictionary/batches.json
 *   npm run dict:fill-batch -- status     # prints each batch's status and counts
 *   npm run dict:fill-batch -- apply      # writes finished results; failed entries stay unfilled
 *
 * Requests are built in memory and uploaded; nothing large touches the disk.
 * Failed entries can be retried later with `npm run dict:fill -- --limit N`.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";

const IDS_FILE = "data/dictionary/batches.json";
const REQUESTS_PER_BATCH = 2000;
const PRICE_IN = 0.3 / 1_000_000 / 2;
const PRICE_OUT = 1.2 / 1_000_000 / 2;

async function main() {
  // Imported lazily so .env is loaded before the AI client reads AI_MODEL / AI_REASONING_EFFORT.
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { and, eq, inArray, isNull } = await import("drizzle-orm");
  const { toFile } = await import("openai");
  const schema = await import("../../src/lib/db/schema");
  const { getChatAI, MODELS } = await import("../../src/lib/ai/client");
  const { parseFill } = await import("../../src/lib/dictionary/ai-fill");
  const { batchRequestLine, readBatchResultLine } = await import("../../src/lib/dictionary/batch");

  const command = process.argv[2];
  const client = postgres(process.env.DATABASE_URL!, { max: 2 });
  const db = drizzle(client, { schema });
  const t = schema.dictionaryEntries;
  const ai = await getChatAI(null);
  const savedIds = (): string[] => (existsSync(IDS_FILE) ? (JSON.parse(readFileSync(IDS_FILE, "utf8")) as string[]) : []);

  try {
    if (command === "submit") {
      const rows = await db
        .select({ id: t.id, lemma: t.lemma, pos: t.pos, gender: t.gender, senses: t.senses })
        .from(t)
        .where(and(isNull(t.aiFilledAt), eq(t.source, "wiktionary")));
      const ids: string[] = [];
      for (let i = 0; i < rows.length; i += REQUESTS_PER_BATCH) {
        const jsonl = rows.slice(i, i + REQUESTS_PER_BATCH).map((r) => batchRequestLine(r, MODELS.enrich)).join("\n") + "\n";
        const file = await ai.files.create({ file: await toFile(Buffer.from(jsonl), `dictionary-${i}.jsonl`), purpose: "batch" });
        const batch = await ai.batches.create({ input_file_id: file.id, endpoint: "/v1/chat/completions", completion_window: "24h" });
        ids.push(batch.id);
        console.log(`submitted ${batch.id}: ${Math.min(REQUESTS_PER_BATCH, rows.length - i)} requests`);
      }
      mkdirSync("data/dictionary", { recursive: true });
      writeFileSync(IDS_FILE, JSON.stringify([...savedIds(), ...ids], null, 2));
      console.log(`${rows.length} entries in ${ids.length} batches; ids saved to ${IDS_FILE}`);
      return;
    }

    if (command === "status") {
      for (const id of savedIds()) {
        const b = await ai.batches.retrieve(id);
        console.log(`${id}: ${b.status} — ${JSON.stringify(b.request_counts)}`);
      }
      return;
    }

    if (command === "apply") {
      let processed = 0;
      let succeeded = 0;
      let promptTokens = 0;
      let completionTokens = 0;
      const failed: string[] = [];
      for (const id of savedIds()) {
        const b = await ai.batches.retrieve(id);
        if (b.status !== "completed" || !b.output_file_id) {
          console.log(`${id}: ${b.status}, skipped`);
          continue;
        }
        const text = await (await ai.files.content(b.output_file_id)).text();
        const results = text.split("\n").filter((l) => l.trim()).map(readBatchResultLine);
        const senseCounts = new Map<string, number>();
        const ids = results.map((r) => r.id);
        for (let i = 0; i < ids.length; i += 1000) {
          const rows = await db.select({ id: t.id, senses: t.senses }).from(t).where(inArray(t.id, ids.slice(i, i + 1000)));
          for (const r of rows) senseCounts.set(r.id, r.senses.length);
        }
        for (const r of results) {
          processed++;
          if ("error" in r) { failed.push(`${r.id}: ${r.error}`); continue; }
          promptTokens += r.promptTokens;
          completionTokens += r.completionTokens;
          const count = senseCounts.get(r.id);
          const extras = count === undefined ? null : parseFill(r.content, count);
          if (!extras) { failed.push(`${r.id}: invalid answer`); continue; }
          await db
            .update(t)
            .set({ aiExtras: extras, aiModel: MODELS.enrich, aiFilledAt: new Date(), updatedAt: new Date() })
            .where(and(eq(t.id, r.id), isNull(t.aiFilledAt)));
          succeeded++;
        }
        console.log(`${id}: applied ${results.length} results`);
      }
      console.log(`processed ${processed} / succeeded ${succeeded} / failed ${failed.length}`);
      for (const f of failed.slice(0, 20)) console.log(`  failed: ${f}`);
      console.log(`tokens: ${promptTokens} prompt, ${completionTokens} completion → $${(promptTokens * PRICE_IN + completionTokens * PRICE_OUT).toFixed(2)} at batch price`);
      return;
    }

    throw new Error("Use: submit | status | apply");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
