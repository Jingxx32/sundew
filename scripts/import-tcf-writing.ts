/**
 * Import the TCF writing bank (tcf_writing_tasks, tcf_writing_sets) from the local,
 * gitignored bank file built by the merge script in scripts/.tcf-cache/.
 *
 *   npm run tcf:writing-import                          # import, then translate what lacks English
 *   npm run tcf:writing-import -- --dry-run             # counts only, writes nothing
 *   npm run tcf:writing-import -- --file <path>         # another bank file
 *
 * Re-runnable: an incoming task that is a near copy of an existing row (same Tâche,
 * containment ≥ 0.6) reuses that row, so user history survives. Nothing is ever deleted.
 * A row may be a reworded copy of another (duplicate_of_id): its months count for the listed
 * task, and two sets are the same when their listed tasks are, while a new set keeps the copy.
 * Incoming tasks are matched against existing rows only, not against each other: the bank
 * file must already be deduplicated (the merge script clusters copies into one task each).
 * Translations run after the import commits and only touch rows still missing one, so an
 * interrupted run resumes where it stopped.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";

import { tcfWritingSets, tcfWritingTasks, type WritingTranslation } from "../src/lib/db/schema";
import { getChatAI, MODELS, REASONING } from "../src/lib/ai/client";
import { matchTasks, matchText, pickFreeSets } from "../src/lib/tcf-writing/import-plan";

const DEFAULT_FILE = "data/tcf-writing/bank.json";
const CONCURRENCY = 6;
const RETRIES = 3;

const Parts = z.object({
  prompt: z.string().optional(),
  title: z.string().optional(),
  document1: z.string().optional(),
  document2: z.string().optional(),
});
const BankFile = z.object({
  version: z.literal(1),
  tasks: z.array(
    z.object({
      key: z.string(),
      tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      fr: Parts.extend({ prompt: z.string() }),
      en: Parts.nullable(),
      months: z.array(z.string().regex(/^\d{4}-\d{2}$/)).min(1),
    }),
  ),
  sets: z.array(z.object({ tasks: z.tuple([z.string(), z.string(), z.string()]), months: z.array(z.string()).min(1) })),
});
type BankTask = z.infer<typeof BankFile>["tasks"][number];

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const newestFirst = (months: Iterable<string>) => [...new Set(months)].sort().reverse();
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

const TranslatedPrompt = z.object({ prompt: z.string() });
const TranslatedDocs = z.object({ title: z.string(), document1: z.string(), document2: z.string() });

async function translate(task: { tache: number; promptFr: string; title: string | null; document1: string | null; document2: string | null }): Promise<WritingTranslation> {
  const ai = await getChatAI(null);
  const docs = task.tache === 3;
  const schema = docs ? TranslatedDocs : TranslatedPrompt;
  const source = docs
    ? JSON.stringify({ title: task.title ?? "", document1: task.document1 ?? "", document2: task.document2 ?? "" })
    : JSON.stringify({ prompt: task.promptFr });
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const res = await ai.chat.completions.parse({
        model: MODELS.enrich,
        ...REASONING,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "Translate the French exam writing prompt in the JSON into natural English for a learner. Return the same keys. Keep names, numbers and word limits as written. An empty string stays empty. Add nothing.",
          },
          { role: "user", content: source },
        ],
        response_format: zodResponseFormat(schema, "translation"),
      });
      const parsed = res.choices[0]?.message?.parsed;
      if (!parsed) throw new Error("empty response");
      return parsed as WritingTranslation;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw lastError;
}

async function main() {
  const file = argValue("--file") ?? DEFAULT_FILE;
  const dryRun = process.argv.includes("--dry-run");
  const bank = BankFile.parse(JSON.parse(readFileSync(file, "utf8")));

  const client = postgres(process.env.DATABASE_URL!, { max: CONCURRENCY });
  const db = drizzle(client);

  const counts = { tasksNew: 0, tasksUpdated: 0, tasksUnchanged: 0, setsNew: 0, setsMoved: 0, setsUnchanged: 0, made: 0, failed: 0, free: 0 };

  await db.transaction(async (tx) => {
    const existing = await tx.select().from(tcfWritingTasks);
    const plan = matchTasks(
      existing.map((row) => ({
        id: row.id,
        tache: row.tache as 1 | 2 | 3,
        matchText: matchText({ tache: row.tache as 1 | 2 | 3, fr: { prompt: row.promptFr, document1: row.document1 ?? "", document2: row.document2 ?? "" } }),
      })),
      bank.tasks.map((task) => ({ key: task.key, tache: task.tache, matchText: matchText(task) })),
    );

    // Several incoming copies may land on one row: merge their months first.
    const rowMonths = new Map(existing.map((row) => [row.id, new Set(row.monthsSeen)]));
    /** The matched row itself, copy or not: what a set shows. */
    const rowOfKey = new Map<string, string>();
    const toInsert: BankTask[] = [];
    // A task matched onto a copy counts for the listed task the copy stands for.
    const primaryOf = new Map(existing.map((row) => [row.id, row.duplicateOfId ?? row.id]));
    for (const task of bank.tasks) {
      const id = plan.get(task.key);
      if (id) {
        rowOfKey.set(task.key, id);
        for (const m of task.months) rowMonths.get(primaryOf.get(id)!)!.add(m);
      } else toInsert.push(task);
    }

    for (const row of existing) {
      const months = newestFirst(rowMonths.get(row.id)!);
      if (sameList(months, newestFirst(row.monthsSeen))) {
        counts.tasksUnchanged++;
        continue;
      }
      counts.tasksUpdated++;
      if (!dryRun)
        await tx
          .update(tcfWritingTasks)
          .set({ monthsSeen: months, lastSeen: months[0], timesSeen: months.length, updatedAt: new Date() })
          .where(eq(tcfWritingTasks.id, row.id));
    }

    for (const task of toInsert) {
      counts.tasksNew++;
      const months = newestFirst(task.months);
      const id = crypto.randomUUID();
      rowOfKey.set(task.key, id);
      primaryOf.set(id, id);
      if (dryRun) continue;
      const en = task.en && Object.values(task.en).some((v) => v) ? task.en : null;
      await tx.insert(tcfWritingTasks).values({
        id,
        tache: task.tache,
        promptFr: task.fr.prompt,
        title: task.tache === 3 ? task.fr.title || null : null,
        document1: task.tache === 3 ? task.fr.document1 ?? null : null,
        document2: task.tache === 3 ? task.fr.document2 ?? null : null,
        translationEn: en,
        lastSeen: months[0],
        timesSeen: months.length,
        monthsSeen: months,
      });
    }

    // Sets: one row per distinct triple of listed tasks.
    const tripleOf = (ids: string[]) => ids.map((id) => primaryOf.get(id)!).join("|");
    // Two sets may differ only in a copy: the newest one then stands for the triple.
    const sets = await tx.select().from(tcfWritingSets).orderBy(asc(tcfWritingSets.month), desc(tcfWritingSets.number));
    const byTriple = new Map(sets.map((set) => [tripleOf([set.task1Id, set.task2Id, set.task3Id]), set]));
    const nextNumber = new Map<string, number>();
    for (const set of sets) nextNumber.set(set.month, Math.max(nextNumber.get(set.month) ?? 0, set.number));
    const takeNumber = (month: string) => {
      const n = (nextNumber.get(month) ?? 0) + 1;
      nextNumber.set(month, n);
      return n;
    };

    const enOfKey = new Map(bank.tasks.map((task) => [task.key, !!task.en]));
    const incomingSets = new Map<string, { rows: string[]; month: string; translated: boolean }>();
    for (const set of bank.sets) {
      const rows = set.tasks.map((key) => rowOfKey.get(key)!);
      const triple = tripleOf(rows);
      const month = newestFirst(set.months)[0];
      const prev = incomingSets.get(triple);
      const translated = set.tasks.every((key) => enOfKey.get(key));
      if (!prev || month > prev.month) incomingSets.set(triple, { rows, month, translated: translated || !!prev?.translated });
    }

    // Insert in a stable order so numbering within a month is reproducible.
    const ordered = [...incomingSets.entries()].sort((a, b) => b[1].month.localeCompare(a[1].month) || a[0].localeCompare(b[0]));
    const setIdOfTriple = new Map<string, string>();
    for (const [triple, { rows, month }] of ordered) {
      const row = byTriple.get(triple);
      if (row) {
        setIdOfTriple.set(triple, row.id);
        if (month > row.month) {
          counts.setsMoved++;
          if (!dryRun) await tx.update(tcfWritingSets).set({ month, number: takeNumber(month) }).where(eq(tcfWritingSets.id, row.id));
        } else counts.setsUnchanged++;
        continue;
      }
      counts.setsNew++;
      const id = crypto.randomUUID();
      setIdOfTriple.set(triple, id);
      const [task1Id, task2Id, task3Id] = rows;
      if (!dryRun) await tx.insert(tcfWritingSets).values({ id, task1Id, task2Id, task3Id, month, number: takeNumber(month) });
    }

    const alreadyFree = sets.filter((set) => set.free).length;
    if (alreadyFree > 0) counts.free = alreadyFree;
    else {
      const keys = pickFreeSets(ordered.map(([triple, v]) => ({ key: triple, month: v.month, translated: v.translated })));
      counts.free = keys.length;
      if (!dryRun)
        for (const key of keys) await tx.update(tcfWritingSets).set({ free: true }).where(eq(tcfWritingSets.id, setIdOfTriple.get(key)!));
    }
  });

  if (!dryRun) {
    const missing = await db.select().from(tcfWritingTasks).where(isNull(tcfWritingTasks.translationEn));
    let next = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next < missing.length) {
          const row = missing[next++];
          try {
            const translation = await translate(row);
            await db.update(tcfWritingTasks).set({ translationEn: translation, updatedAt: new Date() }).where(eq(tcfWritingTasks.id, row.id));
            counts.made++;
          } catch (err) {
            counts.failed++;
            console.error(`translation failed for ${row.id}:`, err instanceof Error ? err.message : err);
          }
        }
      }),
    );
  }

  console.log(
    `${dryRun ? "[dry run] " : ""}tasks: new ${counts.tasksNew} / updated ${counts.tasksUpdated} / unchanged ${counts.tasksUnchanged}` +
      ` · sets: new ${counts.setsNew} / moved ${counts.setsMoved} / unchanged ${counts.setsUnchanged}` +
      ` · translations: made ${counts.made} / failed ${counts.failed} · free sets: ${counts.free}`,
  );
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
