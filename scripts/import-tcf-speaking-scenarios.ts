/**
 * Tag TCF speaking prompts with practice scenarios (tcf_speaking_scenarios) from local,
 * gitignored files, one per Tâche. Scenario titles paraphrase exam content, so the files
 * stay out of git.
 *
 *   npm run tcf:speaking-scenarios-import                 # data/tcf-speaking/task{2,3}-scenarios.json
 *   npm run tcf:speaking-scenarios-import -- --dry-run    # counts only, writes nothing
 *
 * Files list bank keys of primary prompts; each key's prompt must equal exactly one
 * primary row's (a copy may have the same text).
 * Merged duplicates (duplicate_of_id) take their primary's scenario. For each Tâche in the
 * files, the files are the whole truth: rows they do not cover lose their tag and scenarios
 * they no longer have are removed. Prompts, sets and user history are never touched.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { existsSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";

import { tcfSpeakingScenarios, tcfSpeakingTasks } from "../src/lib/db/schema";
import { SPEAKING_CATEGORIES, SPEAKING_TAGS, type SpeakingBankTache } from "../src/lib/tcf-speaking/constants";

const DEFAULT_FILES = [2, 3].map((t) => `data/tcf-speaking/task${t}-scenarios.json`);
const BANK = "data/tcf-speaking/bank.json";

const ScenariosFile = z.object({
  version: z.literal(1),
  tache: z.union([z.literal(2), z.literal(3)]),
  scenarios: z
    .array(z.object({ id: z.string().min(1), category: z.string(), tag: z.string(), title: z.string().min(1), keys: z.array(z.string()).min(1) }))
    .min(1),
});
const BankFile = z.object({ tasks: z.array(z.object({ key: z.string(), tache: z.number(), fr: z.object({ prompt: z.string() }) })) });

/** Problems with a scenarios file on its own (unknown codes, repeated ids or keys, keys not in the bank). */
export function validateScenarios(
  tache: SpeakingBankTache,
  scenarios: z.infer<typeof ScenariosFile>["scenarios"],
  bankTache: Map<string, number>,
): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const keys = new Map<string, string>();
  for (const s of scenarios) {
    if (ids.has(s.id)) problems.push(`T${tache} ${s.id}: duplicate scenario id`);
    ids.add(s.id);
    if (!SPEAKING_CATEGORIES[tache].some((c) => c.code === s.category)) problems.push(`T${tache} ${s.id}: unknown category ${s.category}`);
    if (!SPEAKING_TAGS[tache].some((t) => t.code === s.tag)) problems.push(`T${tache} ${s.id}: unknown tag ${s.tag}`);
    for (const key of s.keys) {
      const other = keys.get(key);
      if (other) problems.push(`T${tache} ${key}: in both ${other} and ${s.id}`);
      keys.set(key, s.id);
      const t = bankTache.get(key);
      if (t === undefined) problems.push(`T${tache} ${s.id}: key ${key} is not in the bank file`);
      else if (t !== tache) problems.push(`T${tache} ${s.id}: key ${key} is a Tâche ${t} prompt`);
    }
  }
  return problems;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const files = DEFAULT_FILES.filter((p) => existsSync(p)).map((p) => ScenariosFile.parse(JSON.parse(readFileSync(p, "utf8"))));
  if (!files.length) throw new Error("No scenarios file found.");
  const bank = BankFile.parse(JSON.parse(readFileSync(BANK, "utf8")));
  const bankTache = new Map(bank.tasks.map((t) => [t.key, t.tache]));
  const bankPrompt = new Map(bank.tasks.map((t) => [t.key, t.fr.prompt]));

  const problems = files.flatMap((f) => validateScenarios(f.tache, f.scenarios, bankTache));
  if (problems.length) throw new Error(`Scenarios files rejected:\n  ${problems.join("\n  ")}`);

  const taches = files.map((f) => f.tache);
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client);
  const counts = { scenariosNew: 0, scenariosUpdated: 0, scenariosUnchanged: 0, scenariosRemoved: 0, tagged: 0, retagged: 0, unchanged: 0, untagged: 0 };

  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: tcfSpeakingTasks.id, tache: tcfSpeakingTasks.tache, promptFr: tcfSpeakingTasks.promptFr, duplicateOfId: tcfSpeakingTasks.duplicateOfId, scenarioId: tcfSpeakingTasks.scenarioId })
        .from(tcfSpeakingTasks)
        .where(inArray(tcfSpeakingTasks.tache, taches));
      const byPrompt = new Map<string, typeof rows>();
      for (const r of rows) byPrompt.set(`${r.tache}|${r.promptFr}`, [...(byPrompt.get(`${r.tache}|${r.promptFr}`) ?? []), r]);

      const existing = await tx.select().from(tcfSpeakingScenarios).where(inArray(tcfSpeakingScenarios.tache, taches));
      const existingByKey = new Map(existing.map((s) => [`${s.tache}|${s.key}`, s]));
      const scenarioOfRow = new Map<string, string>();
      const keep: string[] = [];

      for (const file of files) {
        for (const s of file.scenarios) {
          const values = { category: s.category, tag: s.tag, title: s.title };
          const old = existingByKey.get(`${file.tache}|${s.id}`);
          let id: string;
          if (!old) {
            counts.scenariosNew++;
            id = crypto.randomUUID();
            if (!dryRun) await tx.insert(tcfSpeakingScenarios).values({ id, tache: file.tache, key: s.id, ...values });
          } else {
            id = old.id;
            if (old.category === values.category && old.tag === values.tag && old.title === values.title) counts.scenariosUnchanged++;
            else {
              counts.scenariosUpdated++;
              if (!dryRun) await tx.update(tcfSpeakingScenarios).set({ ...values, updatedAt: new Date() }).where(eq(tcfSpeakingScenarios.id, id));
            }
          }
          keep.push(id);
          for (const key of s.keys) {
            const matches = byPrompt.get(`${file.tache}|${bankPrompt.get(key)}`) ?? [];
            const primaries = matches.filter((r) => !r.duplicateOfId);
            const hits = primaries.length > 0 ? primaries : matches;
            if (hits.length !== 1) problems.push(`T${file.tache} ${s.id}: ${hits.length} rows match key ${key}`);
            else if (hits[0].duplicateOfId) problems.push(`T${file.tache} ${s.id}: key ${key} is a merged duplicate; list its primary`);
            else scenarioOfRow.set(hits[0].id, id);
          }
        }
      }
      // Duplicates follow their primary.
      for (const r of rows) if (r.duplicateOfId && scenarioOfRow.has(r.duplicateOfId)) scenarioOfRow.set(r.id, scenarioOfRow.get(r.duplicateOfId)!);
      const uncovered = rows.filter((r) => !r.duplicateOfId && !scenarioOfRow.has(r.id));
      if (uncovered.length) problems.push(`${uncovered.length} primary prompts have no scenario`);
      if (problems.length) throw new Error(`No match in the database:\n  ${problems.join("\n  ")}`);

      for (const r of rows) {
        const next = scenarioOfRow.get(r.id) ?? null;
        if (r.scenarioId === next) {
          counts.unchanged++;
          continue;
        }
        if (next === null) counts.untagged++;
        else if (r.scenarioId) counts.retagged++;
        else counts.tagged++;
        if (!dryRun) await tx.update(tcfSpeakingTasks).set({ scenarioId: next }).where(eq(tcfSpeakingTasks.id, r.id));
      }

      const stale = existing.filter((s) => !keep.includes(s.id));
      counts.scenariosRemoved = stale.length;
      if (!dryRun && stale.length)
        await tx.delete(tcfSpeakingScenarios).where(and(inArray(tcfSpeakingScenarios.tache, taches), notInArray(tcfSpeakingScenarios.id, keep)));
    });
  } finally {
    await client.end();
  }

  console.log(
    `${dryRun ? "[dry run] " : ""}scenarios: new ${counts.scenariosNew} / updated ${counts.scenariosUpdated} / unchanged ${counts.scenariosUnchanged} / removed ${counts.scenariosRemoved}` +
      ` · prompts: tagged ${counts.tagged} / retagged ${counts.retagged} / unchanged ${counts.unchanged} / untagged ${counts.untagged}`,
  );
}

if (process.argv[1]?.endsWith("import-tcf-speaking-scenarios.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
