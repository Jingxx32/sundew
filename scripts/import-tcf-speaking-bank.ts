/**
 * Import the TCF speaking bank (tcf_speaking_tasks, tcf_speaking_sets) from the local,
 * gitignored bank file built by scripts/.tcf-cache/speaking-merge.mjs.
 *
 *   npm run tcf:speaking-import                      # import, then translate what lacks English
 *   npm run tcf:speaking-import -- --dry-run         # counts only, writes nothing
 *   npm run tcf:speaking-import -- --skip-translate  # import rows only, skip LLM translation
 *   npm run tcf:speaking-import -- --file <path>     # another bank file
 *
 * Re-runnable: an incoming task that matches an existing row (same Tâche, stripped
 * boilerplate containment ≥ 0.75 and Jaccard ≥ 0.60/0.75) reuses that row so user history
 * survives; an identical text always wins over a similar one. Sets keep the wording of the row
 * they matched, and their signature uses primaries. Nothing is ever deleted. Translations run in batches after the import commits
 * and only touch rows still missing one, so an interrupted run resumes where it stopped.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";

import { tcfSpeakingSets, tcfSpeakingTasks } from "../src/lib/db/schema";
import { getChatAI, MODELS, REASONING } from "../src/lib/ai/client";
import {
  matchSpeakingTasks,
  pickFreeSpeakingSets,
  setSignature,
  speakingMatchText,
  type SpeakingTache,
} from "../src/lib/tcf-speaking/import-plan";

const DEFAULT_FILE = "data/tcf-speaking/bank.json";
const CONCURRENCY = 6;
const BATCH_SIZE = 15;
const RETRIES = 3;

const BankFile = z.object({
  version: z.literal(1),
  tasks: z.array(
    z.object({
      key: z.string(),
      tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      fr: z.object({ prompt: z.string().min(1) }),
      en: z.object({ prompt: z.string().min(1) }).nullable().optional(),
      months: z.array(z.string().regex(/^\d{4}-\d{2}$/)).min(1),
    }),
  ),
  sets: z.array(
    z.object({
      tache2: z.array(z.string()).min(1),
      tache3: z.array(z.string()).min(1),
      months: z.array(z.string().regex(/^\d{4}-\d{2}$/)).min(1),
    }),
  ),
});
type BankTask = z.infer<typeof BankFile>["tasks"][number];

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const newestFirst = (months: Iterable<string>) => [...new Set(months)].sort().reverse();
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

const BatchTranslationSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      en: z.string(),
    }),
  ),
});

async function translateBatch(rows: Array<{ id: string; tache: number; promptFr: string }>): Promise<Map<string, string>> {
  const ai = await getChatAI(null);
  const payload = rows.map((r) => ({ id: r.id, tache: r.tache, fr: r.promptFr }));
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
              "Translate each French TCF Canada Expression Orale prompt in the JSON array into natural, accurate English for a learner. Return one item per input id with the exact same id. Preserve role-play perspective (e.g. 'I am your neighbor... You ask me questions about...'), parenthetical topic cues, proper names, and numbers. Add nothing extra.",
          },
          { role: "user", content: JSON.stringify(payload) },
        ],
        response_format: zodResponseFormat(BatchTranslationSchema, "speaking_translations"),
      });
      const parsed = res.choices[0]?.message?.parsed;
      if (!parsed || parsed.items.length === 0) throw new Error("empty response");
      const out = new Map<string, string>();
      for (const item of parsed.items) {
        const cleaned = item.en.trim();
        if (cleaned) out.set(item.id, cleaned);
      }
      return out;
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
  const skipTranslate = process.argv.includes("--skip-translate");
  const bank = BankFile.parse(JSON.parse(readFileSync(file, "utf8")));

  const client = postgres(process.env.DATABASE_URL!, { max: CONCURRENCY });
  const db = drizzle(client);

  const counts = {
    tasksNew: 0,
    tasksUpdated: 0,
    tasksUnchanged: 0,
    setsNew: 0,
    setsUpdated: 0,
    setsUnchanged: 0,
    made: 0,
    failed: 0,
    free: 0,
  };

  await db.transaction(async (tx) => {
    const existing = await tx.select().from(tcfSpeakingTasks);
    const plan = matchSpeakingTasks(
      existing.map((row) => ({
        id: row.id,
        tache: row.tache as SpeakingTache,
        matchText: speakingMatchText(row.tache as SpeakingTache, row.promptFr),
      })),
      bank.tasks.map((task) => ({
        key: task.key,
        tache: task.tache,
        matchText: speakingMatchText(task.tache, task.fr.prompt),
      })),
    );

    const exact = new Map(existing.map((row) => [`${row.tache}|${row.promptFr}`, row.id]));
    const rowMonths = new Map(existing.map((row) => [row.id, new Set(row.monthsSeen)]));
    // A copy matched onto a merged duplicate counts for its primary.
    const primaryOf = new Map(existing.map((row) => [row.id, row.duplicateOfId ?? row.id]));
    const idOfKey = new Map<string, string>();
    /** The matched row itself, copy or not: what a set shows. */
    const rowOfKey = new Map<string, string>();
    const toInsert: BankTask[] = [];
    for (const task of bank.tasks) {
      const matched = exact.get(`${task.tache}|${task.fr.prompt}`) ?? plan.get(task.key);
      const id = matched ? primaryOf.get(matched)! : null;
      if (matched && id) {
        idOfKey.set(task.key, id);
        rowOfKey.set(task.key, matched);
        for (const m of task.months) rowMonths.get(id)!.add(m);
      } else {
        toInsert.push(task);
      }
    }

    for (const row of existing) {
      if (row.duplicateOfId) {
        counts.tasksUnchanged++;
        continue;
      }
      const months = newestFirst(rowMonths.get(row.id)!);
      if (sameList(months, newestFirst(row.monthsSeen))) {
        counts.tasksUnchanged++;
        continue;
      }
      counts.tasksUpdated++;
      if (!dryRun) {
        await tx
          .update(tcfSpeakingTasks)
          .set({ monthsSeen: months, lastSeen: months[0], timesSeen: months.length, updatedAt: new Date() })
          .where(eq(tcfSpeakingTasks.id, row.id));
      }
    }

    for (const task of toInsert) {
      counts.tasksNew++;
      const months = newestFirst(task.months);
      const id = crypto.randomUUID();
      idOfKey.set(task.key, id);
      rowOfKey.set(task.key, id);
      if (dryRun) continue;
      await tx.insert(tcfSpeakingTasks).values({
        id,
        tache: task.tache,
        promptFr: task.fr.prompt,
        translationEn: task.en?.prompt?.trim() || null,
        lastSeen: months[0],
        timesSeen: months.length,
        monthsSeen: months,
      });
    }

    // Sets: one row per distinct combination signature
    const existingSets = await tx.select().from(tcfSpeakingSets);
    const bySig = new Map(existingSets.map((s) => [s.signature, s]));
    const nextNumber = new Map<string, number>();
    for (const s of existingSets) nextNumber.set(s.month, Math.max(nextNumber.get(s.month) ?? 0, s.number));
    const takeNumber = (month: string) => {
      const n = (nextNumber.get(month) ?? 0) + 1;
      nextNumber.set(month, n);
      return n;
    };

    const incomingSets = new Map<string, { task2Ids: string[]; task3Ids: string[]; months: Set<string> }>();
    for (const set of bank.sets) {
      const task2Ids = set.tache2.map((k) => rowOfKey.get(k)!);
      const task3Ids = set.tache3.map((k) => rowOfKey.get(k)!);
      const sig = setSignature(
        set.tache2.map((k) => idOfKey.get(k)!),
        set.tache3.map((k) => idOfKey.get(k)!),
      );
      const prev = incomingSets.get(sig);
      if (prev) {
        for (const m of set.months) prev.months.add(m);
      } else {
        incomingSets.set(sig, { task2Ids, task3Ids, months: new Set(set.months) });
      }
    }

    const ordered = [...incomingSets.entries()]
      .map(([sig, v]) => {
        const months = newestFirst(v.months);
        return { sig, task2Ids: v.task2Ids, task3Ids: v.task3Ids, month: months[0], months };
      })
      .sort((a, b) => b.month.localeCompare(a.month) || a.sig.localeCompare(b.sig));

    const setIdOfSig = new Map<string, string>();
    for (const item of ordered) {
      const row = bySig.get(item.sig);
      if (row) {
        setIdOfSig.set(item.sig, row.id);
        const mergedMonths = newestFirst([...row.monthsSeen, ...item.months]);
        const monthMoved = mergedMonths[0] > row.month;
        const monthsChanged = !sameList(mergedMonths, newestFirst(row.monthsSeen));
        if (monthMoved || monthsChanged) {
          counts.setsUpdated++;
          if (!dryRun) {
            await tx
              .update(tcfSpeakingSets)
              .set({
                month: mergedMonths[0],
                monthsSeen: mergedMonths,
                ...(monthMoved ? { number: takeNumber(mergedMonths[0]) } : {}),
              })
              .where(eq(tcfSpeakingSets.id, row.id));
          }
        } else {
          counts.setsUnchanged++;
        }
        continue;
      }

      counts.setsNew++;
      const id = crypto.randomUUID();
      setIdOfSig.set(item.sig, id);
      if (!dryRun) {
        await tx.insert(tcfSpeakingSets).values({
          id,
          signature: item.sig,
          task2Ids: item.task2Ids,
          task3Ids: item.task3Ids,
          month: item.month,
          monthsSeen: item.months,
          number: takeNumber(item.month),
        });
      }
    }

    const alreadyFree = existingSets.filter((s) => s.free).length;
    if (alreadyFree > 0) {
      counts.free = alreadyFree;
    } else {
      const freeSigs = pickFreeSpeakingSets(ordered.map((o) => ({ key: o.sig, month: o.month })));
      counts.free = freeSigs.length;
      if (!dryRun) {
        for (const sig of freeSigs) {
          await tx.update(tcfSpeakingSets).set({ free: true }).where(eq(tcfSpeakingSets.id, setIdOfSig.get(sig)!));
        }
      }
    }
  });

  if (!dryRun && !skipTranslate) {
    const missing = await db.select().from(tcfSpeakingTasks).where(isNull(tcfSpeakingTasks.translationEn));
    const batches: Array<typeof missing> = [];
    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      batches.push(missing.slice(i, i + BATCH_SIZE));
    }
    console.log(`Translating ${missing.length} speaking prompts in ${batches.length} batches (concurrency=${CONCURRENCY})...`);

    let next = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next < batches.length) {
          const batchIdx = next++;
          const batch = batches[batchIdx];
          try {
            const translations = await translateBatch(batch);
            for (const row of batch) {
              const en = translations.get(row.id);
              if (en) {
                await db
                  .update(tcfSpeakingTasks)
                  .set({ translationEn: en, updatedAt: new Date() })
                  .where(eq(tcfSpeakingTasks.id, row.id));
                counts.made++;
              } else {
                counts.failed++;
              }
            }
            if ((batchIdx + 1) % 10 === 0 || batchIdx + 1 === batches.length) {
              console.log(`  batch ${batchIdx + 1}/${batches.length} done (translated=${counts.made}, failed=${counts.failed})`);
            }
          } catch (err) {
            counts.failed += batch.length;
            console.error(`batch ${batchIdx + 1} failed:`, err instanceof Error ? err.message : err);
          }
        }
      }),
    );
  }

  console.log(
    `${dryRun ? "[dry run] " : ""}tasks: new ${counts.tasksNew} / updated ${counts.tasksUpdated} / unchanged ${counts.tasksUnchanged}` +
      ` · sets: new ${counts.setsNew} / updated ${counts.setsUpdated} / unchanged ${counts.setsUnchanged}` +
      ` · translations: made ${counts.made} / failed ${counts.failed} · free sets: ${counts.free}`,
  );
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
