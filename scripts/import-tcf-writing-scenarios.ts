/**
 * Tag TCF writing tasks with practice scenarios (tcf_writing_scenarios) from local,
 * gitignored scenarios files, one per Tâche. The scenario titles paraphrase exam content,
 * so the files stay out of git.
 *
 *   npm run tcf:writing-scenarios-import                    # every data/tcf-writing/task{1,2,3}-scenarios.json present
 *   npm run tcf:writing-scenarios-import -- --dry-run       # counts only, writes nothing
 *   npm run tcf:writing-scenarios-import -- --file <path> [--file <path>] --bank <path>
 *
 * Each scenario lists bank keys ("t1-0"); a key's prompt (Tâche 3: its two documents) in the
 * bank file must equal exactly one listed task row's (never a copy's), or nothing is written. For each Tâche in the
 * files, the files are the whole truth: rows they do not list lose their tag and scenarios
 * they no longer have are removed (no user data points at a scenario). Tasks and user history
 * are never touched.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { existsSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";

import { tcfWritingScenarios, tcfWritingTasks } from "../src/lib/db/schema";
import { SCENARIO_CATEGORIES, SCENARIO_FORMATS, SCENARIO_REGISTERS, SCENARIO_TAGS, type Tache } from "../src/lib/tcf-writing/constants";

const DEFAULT_FILES = [1, 2, 3].map((tache) => `data/tcf-writing/task${tache}-scenarios.json`);
const DEFAULT_BANK = "data/tcf-writing/bank.json";

const ScenariosFile = z.object({
  version: z.literal(1),
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  scenarios: z
    .array(
      z.object({
        id: z.string().min(1),
        category: z.string(),
        tag: z.string(),
        register: z.enum(SCENARIO_REGISTERS).optional(),
        format: z.enum(SCENARIO_FORMATS).optional(),
        title: z.string().min(1),
        keys: z.array(z.string()).min(1),
      }),
    )
    .min(1),
});
const BankFile = z.object({
  tasks: z.array(
    z.object({
      key: z.string(),
      tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      fr: z.object({ prompt: z.string(), document1: z.string().optional(), document2: z.string().optional() }),
    }),
  ),
});
type BankTask = z.infer<typeof BankFile>["tasks"][number];

/** What identifies a task: the prompt, or for Tâche 3 its two documents. */
const identity = (tache: number, prompt: string, document1: string | null | undefined, document2: string | null | undefined) =>
  tache === 3 ? `${document1 ?? ""}\u0000${document2 ?? ""}` : prompt;

function argValues(name: string): string[] {
  return process.argv.flatMap((arg, i) => (arg === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const paths = argValues("--file").length ? argValues("--file") : DEFAULT_FILES.filter((path) => existsSync(path));
  if (!paths.length) throw new Error("No scenarios file found.");
  const files = paths.map((path) => ScenariosFile.parse(JSON.parse(readFileSync(path, "utf8"))));
  const bank = BankFile.parse(JSON.parse(readFileSync(argValues("--bank")[0] ?? DEFAULT_BANK, "utf8")));
  const bankByKey = new Map(bank.tasks.map((task) => [task.key, task]));

  const taches = files.map((file) => file.tache);
  if (new Set(taches).size !== taches.length) throw new Error("Two files for the same Tâche.");

  // Validate the files on their own before touching the database.
  const problems: string[] = [];
  const scenarios = files.flatMap((file) => {
    const tache = file.tache as Tache;
    const seenKeys = new Map<string, string>();
    const seenIds = new Set<string>();
    const list = file.scenarios.map((s) => {
      if (seenIds.has(s.id)) problems.push(`T${tache} ${s.id}: duplicate scenario id`);
      seenIds.add(s.id);
      if (!SCENARIO_CATEGORIES[tache].some((c) => c.code === s.category)) problems.push(`T${tache} ${s.id}: unknown category ${s.category}`);
      if (!SCENARIO_TAGS[tache].some((t) => t.code === s.tag)) problems.push(`T${tache} ${s.id}: unknown tag ${s.tag}`);
      const tasks: BankTask[] = [];
      for (const key of s.keys) {
        const other = seenKeys.get(key);
        if (other) problems.push(`T${tache} ${key}: in both ${other} and ${s.id}`);
        seenKeys.set(key, s.id);
        const task = bankByKey.get(key);
        if (!task) problems.push(`T${tache} ${s.id}: key ${key} is not in the bank file`);
        else if (task.tache !== tache) problems.push(`T${tache} ${s.id}: key ${key} is a Tâche ${task.tache} task`);
        else tasks.push(task);
      }
      return { ...s, tache, identities: tasks.map((t) => identity(tache, t.fr.prompt, t.fr.document1, t.fr.document2)) };
    });
    const bankCount = bank.tasks.filter((t) => t.tache === tache).length;
    if (seenKeys.size !== bankCount) problems.push(`T${tache}: the file tags ${seenKeys.size} of the bank's ${bankCount} tasks`);
    return list;
  });
  if (problems.length) throw new Error(`Scenarios files rejected:\n  ${problems.join("\n  ")}`);

  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client);
  const counts = new Map(
    taches.map((t) => [t, { scenariosNew: 0, scenariosUpdated: 0, scenariosUnchanged: 0, scenariosRemoved: 0, tasksTagged: 0, tasksRetagged: 0, tasksUnchanged: 0, tasksUntagged: 0 }]),
  );

  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: tcfWritingTasks.id,
          tache: tcfWritingTasks.tache,
          promptFr: tcfWritingTasks.promptFr,
          document1: tcfWritingTasks.document1,
          document2: tcfWritingTasks.document2,
          duplicateOfId: tcfWritingTasks.duplicateOfId,
          scenarioId: tcfWritingTasks.scenarioId,
        })
        .from(tcfWritingTasks)
        .where(inArray(tcfWritingTasks.tache, taches));
      const rowsByIdentity = new Map<string, typeof rows>();
      for (const row of rows) {
        const id = `${row.tache}|${identity(row.tache, row.promptFr, row.document1, row.document2)}`;
        rowsByIdentity.set(id, [...(rowsByIdentity.get(id) ?? []), row]);
      }

      // Every key must name exactly one row, and no row twice.
      const rowsOfScenario = new Map<string, typeof rows>();
      const usedRows = new Set<string>();
      for (const s of scenarios) {
        const found: typeof rows = [];
        for (const text of s.identities) {
          const hits = rowsByIdentity.get(`${s.tache}|${text}`) ?? [];
          if (hits.length !== 1) problems.push(`T${s.tache} ${s.id}: ${hits.length} rows match "${text.slice(0, 60)}…"`);
          else if (hits[0].duplicateOfId) problems.push(`T${s.tache} ${s.id}: "${text.slice(0, 60)}…" is a copy; list the task it copies`);
          else if (usedRows.has(hits[0].id)) problems.push(`T${s.tache} ${s.id}: row ${hits[0].id} is claimed twice`);
          else {
            usedRows.add(hits[0].id);
            found.push(hits[0]);
          }
        }
        rowsOfScenario.set(`${s.tache}|${s.id}`, found);
      }
      if (problems.length) throw new Error(`No match in the database:\n  ${problems.join("\n  ")}`);

      const existing = await tx.select().from(tcfWritingScenarios).where(inArray(tcfWritingScenarios.tache, taches));
      const existingByKey = new Map(existing.map((s) => [`${s.tache}|${s.key}`, s]));
      const idOfScenario = new Map<string, string>();
      for (const s of scenarios) {
        const count = counts.get(s.tache)!;
        const values = { category: s.category, tag: s.tag, register: s.register ?? null, format: s.format ?? null, title: s.title };
        const old = existingByKey.get(`${s.tache}|${s.id}`);
        if (!old) {
          count.scenariosNew++;
          const id = crypto.randomUUID();
          idOfScenario.set(`${s.tache}|${s.id}`, id);
          if (!dryRun) await tx.insert(tcfWritingScenarios).values({ id, tache: s.tache, key: s.id, ...values });
          continue;
        }
        idOfScenario.set(`${s.tache}|${s.id}`, old.id);
        const same = (Object.keys(values) as Array<keyof typeof values>).every((k) => old[k] === values[k]);
        if (same) count.scenariosUnchanged++;
        else {
          count.scenariosUpdated++;
          if (!dryRun) await tx.update(tcfWritingScenarios).set({ ...values, updatedAt: new Date() }).where(eq(tcfWritingScenarios.id, old.id));
        }
      }

      for (const s of scenarios) {
        const count = counts.get(s.tache)!;
        const scenarioId = idOfScenario.get(`${s.tache}|${s.id}`)!;
        for (const row of rowsOfScenario.get(`${s.tache}|${s.id}`)!) {
          if (row.scenarioId === scenarioId) {
            count.tasksUnchanged++;
            continue;
          }
          if (row.scenarioId) count.tasksRetagged++;
          else count.tasksTagged++;
          if (!dryRun) await tx.update(tcfWritingTasks).set({ scenarioId }).where(eq(tcfWritingTasks.id, row.id));
        }
      }

      const untag = rows.filter((row) => row.scenarioId && !usedRows.has(row.id));
      for (const row of untag) counts.get(row.tache as Tache)!.tasksUntagged++;
      if (!dryRun && untag.length)
        await tx.update(tcfWritingTasks).set({ scenarioId: null }).where(inArray(tcfWritingTasks.id, untag.map((row) => row.id)));

      const keep = [...idOfScenario.values()];
      const stale = existing.filter((s) => !keep.includes(s.id));
      for (const s of stale) counts.get(s.tache as Tache)!.scenariosRemoved++;
      if (!dryRun && stale.length)
        await tx.delete(tcfWritingScenarios).where(and(inArray(tcfWritingScenarios.tache, taches), notInArray(tcfWritingScenarios.id, keep)));
    });
  } finally {
    await client.end();
  }

  for (const [tache, c] of counts)
    console.log(
      `${dryRun ? "[dry run] " : ""}Tâche ${tache} · scenarios: new ${c.scenariosNew} / updated ${c.scenariosUpdated} / unchanged ${c.scenariosUnchanged}` +
        ` / removed ${c.scenariosRemoved} · tasks: tagged ${c.tasksTagged} / retagged ${c.tasksRetagged} / unchanged ${c.tasksUnchanged} / untagged ${c.tasksUntagged}`,
    );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
