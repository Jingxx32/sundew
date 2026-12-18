/**
 * Machine-translate TCF Reading questions (passage + prompt + 4 options) into
 * English (`tcf_questions.translation_en`), matching the Markdown format used
 * by existing reading explanations:
 *
 *   **Question** — ...
 *
 *   **Text**
 *
 *   > ...
 *
 *   **Options** — A. ... · B. ... · C. ... · D. ...
 *
 * Uses Nebius Token Factory (`getChatAI(null)`, `MODELS.enrich`).
 * Translates only canonical rows (`duplicate_of_id IS NULL`) whose
 * `translation_en` is still null, then propagates translations to duplicates.
 *
 *   npx tsx scripts/translate-tcf-reading.ts              # translate all missing + sync duplicates
 *   npx tsx scripts/translate-tcf-reading.ts --limit 5    # first 5 unique rows only
 *   npx tsx scripts/translate-tcf-reading.ts --dry-run    # count only, no API calls
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import { tcfSets, tcfQuestions } from "../src/lib/db/schema";
import { getChatAI, MODELS, REASONING } from "../src/lib/ai/client";
import { reflowPassage } from "../src/lib/tcf/reflow-passage";

const CONCURRENCY = 8;
const RETRIES = 3;
const LETTERS = ["A", "B", "C", "D"] as const;

const SYSTEM = `You translate French TCF reading comprehension questions into natural, accurate English for a learner.

You will receive a French Question, a French Text (passage), and four French Options (A–D).
Output ONLY the English translation in this exact Markdown structure:

**Question** — <English translation of the question>

**Text**

> <Paragraph 1 of the English translation>
>
> <Paragraph 2 of the English translation, if there are multiple paragraphs>

**Options** — A. <Option A> · B. <Option B> · C. <Option C> · D. <Option D>

Rules:
- Translate faithfully and naturally into English without explaining or giving away the answer.
- Prefix every line of the **Text** section with \`> \` (and \`>\` on blank lines between paragraphs).
- Keep proper names, brand names, addresses, dates, URLs, and numbers accurate to the source.
- Keep all four options on the single **Options** line, separated by \` · \`.
- Do not add headings, notes, commentary, or markdown fences.`;

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function buildUserPrompt(questionText: string, passage: string, options: string[]): string {
  const paragraphs = reflowPassage(passage).join("\n\n");
  const opts = options.map((o, i) => `${LETTERS[i]}. ${o}`).join("\n");
  return `Question:\n${questionText}\n\nText:\n${paragraphs}\n\nOptions:\n${opts}`;
}

function normalizeOutput(raw: string): string {
  // Strip accidental code fences if the model wrapped its output
  const text = raw.trim().replace(/^```(?:markdown|md)?\n?/i, "").replace(/\n?```$/, "").trim();
  // Validate required sections exist
  if (!text.includes("**Question**") || !text.includes("**Text**") || !text.includes("**Options**")) {
    throw new Error(`Malformed translation output: ${text.slice(0, 120)}`);
  }
  return text;
}

async function translate(questionText: string, passage: string, options: string[]): Promise<string> {
  const ai = await getChatAI(null);
  const userContent = buildUserPrompt(questionText, passage, options);
  let lastError: unknown;

  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const res = await ai.chat.completions.create({
        model: MODELS.enrich,
        ...REASONING,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: userContent },
        ],
      });
      const content = res.choices[0]?.message?.content?.trim();
      if (!content) throw new Error("empty response");
      return normalizeOutput(content);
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
      questionText: tcfQuestions.questionText,
      passage: tcfQuestions.passage,
      options: tcfQuestions.options,
      free: tcfSets.free,
      test: tcfSets.testNumber,
      q: tcfQuestions.orderIndex,
    })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(
      and(
        eq(tcfSets.skill, "reading"),
        isNull(tcfQuestions.duplicateOfId),
        isNull(tcfQuestions.translationEn),
      ),
    )
    .orderBy(desc(tcfSets.free), asc(tcfSets.testNumber), asc(tcfQuestions.orderIndex));

  const rows = limit ? await query.limit(limit) : await query;

  console.log(`${rows.length} canonical reading question(s) to translate with Nebius (${MODELS.enrich}).`);
  if (dryRun) {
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
      const label = `CE-${row.free ? "G" : "T"}${row.test}-Q${row.q}`;
      try {
        const en = await translate(row.questionText, row.passage ?? "", row.options);
        await db.update(tcfQuestions).set({ translationEn: en }).where(eq(tcfQuestions.id, row.id));
        done++;
      } catch (err) {
        failed++;
        console.error(`✗ ${label}: ${err instanceof Error ? err.message : err}`);
      }
      const total = done + failed;
      if (total % 25 === 0 || total === rows.length) {
        const secs = Math.round((Date.now() - started) / 1000);
        console.log(`  ${total}/${rows.length} (${failed} failed, ${secs}s)`);
      }
    }
  }

  if (rows.length > 0) {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
  }

  // Propagate canonical translations to duplicate copies that still lack translation_en
  const synced = await db.execute(sql`
    UPDATE tcf_questions dup
    SET translation_en = canon.translation_en
    FROM tcf_questions canon
    JOIN tcf_sets s ON s.id = canon.set_id
    WHERE dup.duplicate_of_id = canon.id
      AND s.skill = 'reading'
      AND dup.translation_en IS NULL
      AND canon.translation_en IS NOT NULL
  `);
  const syncedCount = Array.isArray(synced) ? (synced as { count?: number }).count ?? 0 : 0;

  await client.end();
  console.log(`\nProcessed ${done + failed}: ${done} translated, ${failed} failed. Synced duplicates: ${syncedCount}.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
