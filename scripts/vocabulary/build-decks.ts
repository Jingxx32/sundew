/**
 * Build/refresh the curated TCF Leveled Vocabulary decks (A1–C2) from unique
 * TCF Reading + Listening questions and the shared Wiktionary dictionary.
 *
 *   npm run vocab:build-decks -- --dry-run   # counts, top A1 samples and changes to the live deck, writes nothing
 *   npm run vocab:build-decks                # updates vocab_deck_entries
 *
 * Learners' progress hangs on the deck rows and is deleted with them. So a word that only changes
 * its dictionary entry keeps its row, and the build stops if it would drop a word someone has studied.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { eq, inArray, isNull, sql } from "drizzle-orm";

import * as schema from "../../src/lib/db/schema";
import { curateLeveledDecks, type CuratedDeckItem, type CurationQuestion } from "../../src/lib/vocabulary/deck-curation";

const CHUNK = 500;

/** What a build changes in the live deck. */
async function planChanges(db: Pick<PostgresJsDatabase<typeof schema>, "select" | "selectDistinct">, items: CuratedDeckItem[]) {
  const live = await db
    .select({
      id: schema.vocabDeckEntries.id,
      entryId: schema.vocabDeckEntries.entryId,
      level: schema.vocabDeckEntries.level,
      totalCount: schema.vocabDeckEntries.totalCount,
      lemma: schema.dictionaryEntries.lemma,
    })
    .from(schema.vocabDeckEntries)
    .innerJoin(schema.dictionaryEntries, eq(schema.dictionaryEntries.id, schema.vocabDeckEntries.entryId));
  const progress = await db.selectDistinct({ id: schema.userVocabDeckProgress.deckEntryId }).from(schema.userVocabDeckProgress);
  const studied = new Set(progress.map((p) => p.id));

  const newByEntry = new Map(items.map((i) => [i.entryId, i]));
  const newByLemma = new Map(items.map((i) => [i.lemma, i]));
  const gone = live.filter((l) => !newByEntry.has(l.entryId));
  const moved = gone.flatMap((l) => {
    const item = newByLemma.get(l.lemma);
    return item ? [{ id: l.id, entryId: item.entryId }] : [];
  });
  const removed = gone.filter((l) => !newByLemma.has(l.lemma));
  const liveLemmas = new Set(live.map((l) => l.lemma));
  return {
    moved,
    removed,
    added: items.filter((i) => !liveLemmas.has(i.lemma)),
    studied: live.filter((l) => studied.has(l.id)).map((l) => ({ ...l, now: newByEntry.get(l.entryId) ?? newByLemma.get(l.lemma) })),
    removedStudied: removed.filter((l) => studied.has(l.id)),
  };
}

const list = (words: { lemma: string; totalCount: number }[], n = 40) =>
  [...words].sort((a, b) => b.totalCount - a.totalCount).slice(0, n).map((w) => `${w.lemma} ${w.totalCount}`).join(", ");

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

    const changes = await planChanges(db, items);
    console.log(`\nAgainst the live deck: ${changes.added.length} words added, ${changes.removed.length} removed, ${changes.moved.length} moved to another dictionary entry.`);
    console.log(`  Added, most frequent: ${list(changes.added)}`);
    console.log(`  Removed, most frequent: ${list(changes.removed)}`);
    console.log(`  Studied words: ${changes.studied.length}, of which removed: ${changes.removedStudied.length}`);
    for (const w of changes.studied) {
      console.log(`    ${w.lemma}: ${w.level} → ${w.now ? `${w.now.level} pack ${w.now.packNumber}` : "REMOVED"}`);
    }

    if (dryRun) {
      console.log(`\nDry run: nothing written. (${((Date.now() - started) / 1000).toFixed(1)} s)`);
      return;
    }

    await db.transaction(async (tx) => {
      // Planned again inside the transaction, so a word studied since the report above counts.
      const { moved, removed, removedStudied } = await planChanges(tx, items);
      if (removedStudied.length > 0) {
        throw new Error(`Nothing written: this build would delete progress on ${removedStudied.map((w) => w.lemma).join(", ")}.`);
      }
      for (const { id, entryId } of moved) {
        await tx.update(schema.vocabDeckEntries).set({ entryId }).where(eq(schema.vocabDeckEntries.id, id));
      }
      if (removed.length > 0) {
        await tx.delete(schema.vocabDeckEntries).where(inArray(schema.vocabDeckEntries.id, removed.map((w) => w.id)));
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
