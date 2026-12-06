/**
 * Machine-translate listening transcripts into English (tcf_questions.transcript_en),
 * shown in the transcript panel's English tab.
 *
 *   npx tsx scripts/translate-tcf-transcripts.ts               # every transcript still missing one
 *   npx tsx scripts/translate-tcf-transcripts.ts --limit 20    # first 20 only
 *   npx tsx scripts/translate-tcf-transcripts.ts --dry-run     # count, translate nothing
 *
 * Only rows with transcript_en null are touched, so the script resumes where it stopped.
 * Re-importing a test drops its translations; run this again afterwards.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";

import { tcfSets, tcfQuestions } from "../src/lib/db/schema";
import { getChatAI, MODELS, REASONING } from "../src/lib/ai/client";

const CONCURRENCY = 6;
const RETRIES = 3;

const SYSTEM = `You translate French listening-exam transcripts into natural English for a learner.

The transcript is raw OCR of exam audio. Rules:
- Translate everything, including a question that may be fused onto the end.
- Keep the line structure: one output line per input line, in the same order. Do not merge, split or re-flow lines. A transcript written as one long line stays one long line.
- Keep option labels such as "A." exactly as they are.
- Keep proper names, brand names and places as written. Write numbers as in the source.
- Do not add speaker labels, notes, quotes, headings or commentary. Do not correct or complete the French.
- Output only the English translation.`;

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function translate(transcript: string): Promise<string> {
  const ai = await getChatAI(null);
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const res = await ai.chat.completions.create({
        model: MODELS.enrich,
        ...REASONING,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: transcript },
        ],
      });
      const text = res.choices[0]?.message?.content?.trim();
      if (!text) throw new Error("empty response");
      return text;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw lastError;
}

async function main() {
  const limit = argValue("--limit") ? Number(argValue("--limit")) : undefined;
  const dryRun = process.argv.includes("--dry-run");

  const client = postgres(process.env.DATABASE_URL!, { max: CONCURRENCY });
  const db = drizzle(client);

  const query = db
    .select({
      id: tcfQuestions.id,
      transcript: tcfQuestions.transcript,
      free: tcfSets.free,
      test: tcfSets.testNumber,
      q: tcfQuestions.orderIndex,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfSets.skill, "listening"), isNotNull(tcfQuestions.transcript), isNull(tcfQuestions.transcriptEn)))
    .orderBy(desc(tcfSets.free), asc(tcfSets.testNumber), asc(tcfQuestions.orderIndex));
  const rows = limit ? await query.limit(limit) : await query;

  console.log(`${rows.length} transcript(s) to translate with ${MODELS.enrich}.`);
  if (dryRun || rows.length === 0) {
    await client.end();
    return;
  }

  let done = 0;
  let failed = 0;
  let next = 0;
  const started = Date.now();

  async function worker() {
    while (next < rows.length) {
      const row = rows[next++];
      const label = `${row.free ? "G" : "T"}${row.test}-Q${row.q}`;
      try {
        const en = await translate(row.transcript!);
        await db.update(tcfQuestions).set({ transcriptEn: en }).where(eq(tcfQuestions.id, row.id));
        done++;
      } catch (err) {
        failed++;
        console.error(`✗ ${label}: ${err instanceof Error ? err.message : err}`);
      }
      const total = done + failed;
      if (total % 50 === 0 || total === rows.length) {
        const secs = Math.round((Date.now() - started) / 1000);
        console.log(`  ${total}/${rows.length} (${failed} failed, ${secs}s)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await client.end();
  console.log(`\nProcessed ${done + failed}: ${done} translated, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
