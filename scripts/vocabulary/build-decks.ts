/**
 * Build/refresh the curated TCF Leveled Vocabulary decks (A1–C2) from unique
 * TCF Reading + Listening questions and the shared Wiktionary dictionary.
 *
 *   npm run vocab:build-decks -- --dry-run   # inspect counts + top A1 samples, writes nothing
 *   npm run vocab:build-decks                # upserts vocab_deck_entries (preserves user progress)
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, isNull, notInArray, sql } from "drizzle-orm";

import * as schema from "../../src/lib/db/schema";
import { curateLeveledDecks, type CurationQuestion } from "../../src/lib/vocabulary/deck-curation";

const CHUNK = 500;

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const started = Date.now();
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client, { schema });

  try {
    // 1. Load unique TCF questions (duplicate_of_id IS NULL) joined with their skill.
    const qRows = await db
      .select({
        id: schema.tcfQuestions.id,
        skill: schema.tcfSets.skill,
        level: schema.tcfQuestions.level,
        questionText: schema.tcfQuestions.questionText,
        options: schema.tcfQuestions.options,
        passage: schema.tcfQuestions.passage,
        transcript: schema.tcfQuestions.transcript,
      })
      .from(schema.tcfQuestions)
      .innerJoin(schema.tcfSets, eq(schema.tcfSets.id, schema.tcfQuestions.setId))
      .where(isNull(schema.tcfQuestions.duplicateOfId));

    const questions: CurationQuestion[] = qRows.map((r) => ({
      id: r.id,
      skill: r.skill,
      level: r.level,
      texts: [r.questionText, ...(r.options ?? []), r.passage ?? "", r.transcript ?? ""],
    }));

    // 2. Load dictionary entries and forms.
    const entries = await db
      .select({
        id: schema.dictionaryEntries.id,
        lemma: schema.dictionaryEntries.lemma,
        pos: schema.dictionaryEntries.pos,
        etymology: schema.dictionaryEntries.etymology,
        gender: schema.dictionaryEntries.gender,
        senses: schema.dictionaryEntries.senses,
        aiExtras: schema.dictionaryEntries.aiExtras,
      })
      .from(schema.dictionaryEntries);

    const forms = await db
      .select({
        form: schema.dictionaryForms.form,
        entryId: schema.dictionaryForms.entryId,
        description: schema.dictionaryForms.description,
      })
      .from(schema.dictionaryForms);

    const items = curateLeveledDecks(questions, entries, forms);

    const countsByLevel = new Map<string, number>();
    for (const item of items) {
      countsByLevel.set(item.level, (countsByLevel.get(item.level) ?? 0) + 1);
    }
    console.log(`Curated ${items.length} deck entries from ${questions.length} unique TCF questions:`);
    for (const lvl of ["A1", "A2", "B1", "B2", "C1", "C2"]) {
      const n = countsByLevel.get(lvl) ?? 0;
      console.log(`  ${lvl}: ${n} words (${Math.ceil(n / 20)} packs)`);
    }

    const a1 = items.filter((i) => i.level === "A1");
    console.log("\nTop 30 A1 words:");
    for (const w of a1.slice(0, 30)) {
      console.log(`  #${w.rank} ${w.lemma} (${w.pos}) — L:${w.listeningCount} R:${w.readingCount} Total:${w.totalCount}`);
    }
    console.log("\nSample A1 words (#100–#120):");
    for (const w of a1.slice(99, 120)) {
      console.log(`  #${w.rank} ${w.lemma} (${w.pos}) — L:${w.listeningCount} R:${w.readingCount} Total:${w.totalCount}`);
    }

    if (dryRun) {
      console.log(`\nDry run: nothing written. (${((Date.now() - started) / 1000).toFixed(1)} s)`);
      return;
    }

    await db.transaction(async (tx) => {
      const keptEntryIds = items.map((i) => i.entryId);
      if (keptEntryIds.length > 0) {
        await tx.delete(schema.vocabDeckEntries).where(notInArray(schema.vocabDeckEntries.entryId, keptEntryIds));
      }
      for (let i = 0; i < items.length; i += CHUNK) {
        const batch = items.slice(i, i + CHUNK).map((w) => ({
          entryId: w.entryId,
          level: w.level,
          rank: w.rank,
          packNumber: w.packNumber,
          listeningCount: w.listeningCount,
          readingCount: w.readingCount,
          totalCount: w.totalCount,
        }));
        await tx
          .insert(schema.vocabDeckEntries)
          .values(batch)
          .onConflictDoUpdate({
            target: schema.vocabDeckEntries.entryId,
            set: {
              level: sql`excluded.level`,
              rank: sql`excluded.rank`,
              packNumber: sql`excluded.pack_number`,
              listeningCount: sql`excluded.listening_count`,
              readingCount: sql`excluded.reading_count`,
              totalCount: sql`excluded.total_count`,
              updatedAt: sql`now()`,
            },
          });
      }
    });

    console.log(`\nCommitted ${items.length} deck entries in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
