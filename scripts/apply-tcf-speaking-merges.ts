/**
 * Apply the reviewed semantic merges (data/tcf-speaking/semantic-merges.json) to the
 * speaking bank: each duplicate row gets duplicate_of_id = its primary, the primary takes the
 * union of months, and set signatures are recomputed from primaries (sets that become identical
 * merge). Sets keep pointing at the original rows, so they show the source's own wording.
 * Rows are never deleted. Re-runnable.
 *
 *   npx tsx scripts/apply-tcf-speaking-merges.ts [--dry-run]
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { tcfSpeakingSets, tcfSpeakingTasks } from "../src/lib/db/schema";
import { setSignature } from "../src/lib/tcf-speaking/import-plan";

const Merges = z.object({
  version: z.literal(1),
  groups: z.array(z.object({ tache: z.number(), primary: z.string(), duplicates: z.array(z.string()).min(1) })),
});
const Bank = z.object({ tasks: z.array(z.object({ key: z.string(), tache: z.number(), fr: z.object({ prompt: z.string() }) })) });

const newestFirst = (m: Iterable<string>) => [...new Set(m)].sort().reverse();

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const merges = Merges.parse(JSON.parse(readFileSync("data/tcf-speaking/semantic-merges.json", "utf8")));
  const bank = Bank.parse(JSON.parse(readFileSync("data/tcf-speaking/bank.json", "utf8")));
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client);
  const counts = { duplicates: 0, primaries: 0, setsResigned: 0, setsMerged: 0 };

  await db.transaction(async (tx) => {
    const rows = await tx.select().from(tcfSpeakingTasks);
    // A copy can have the same text as its primary, so a text may name two rows: primaries first.
    const idsOfPrompt = new Map<string, string[]>();
    for (const r of [...rows].sort((a, b) => Number(!!a.duplicateOfId) - Number(!!b.duplicateOfId))) {
      const key = `${r.tache}|${r.promptFr}`;
      idsOfPrompt.set(key, [...(idsOfPrompt.get(key) ?? []), r.id]);
    }
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const idOfKey = (key: string, not?: string) => {
      const t = bank.tasks.find((x) => x.key === key);
      const id = t && idsOfPrompt.get(`${t.tache}|${t.fr.prompt}`)?.find((x) => x !== not);
      if (!id) throw new Error(`bank key ${key} has no row`);
      return id;
    };

    // primaryOf: every task id -> its primary id (itself when not merged)
    const primaryOf = new Map(rows.map((r) => [r.id, r.duplicateOfId ?? r.id]));
    for (const g of merges.groups) {
      const p = idOfKey(g.primary);
      const dups = g.duplicates.map((key) => idOfKey(key, p));
      const months = new Set(rowById.get(p)!.monthsSeen);
      for (const d of dups) {
        for (const m of rowById.get(d)!.monthsSeen) months.add(m);
        primaryOf.set(d, p);
        counts.duplicates++;
        if (!dryRun) await tx.update(tcfSpeakingTasks).set({ duplicateOfId: p, updatedAt: new Date() }).where(eq(tcfSpeakingTasks.id, d));
      }
      const list = newestFirst(months);
      counts.primaries++;
      if (!dryRun)
        await tx
          .update(tcfSpeakingTasks)
          .set({ duplicateOfId: null, monthsSeen: list, lastSeen: list[0], timesSeen: list.length, updatedAt: new Date() })
          .where(eq(tcfSpeakingTasks.id, p));
    }

    // Sets: sign with primaries; identical sets merge into the one seen most recently.
    const sets = await tx.select().from(tcfSpeakingSets);
    const keep = new Map<string, (typeof sets)[number]>();
    const ordered = [...sets].sort((a, b) => b.month.localeCompare(a.month) || a.number - b.number);
    for (const s of ordered) {
      const primaries = (ids: string[]) => ids.map((id) => primaryOf.get(id) ?? id);
      const sig = setSignature(primaries(s.task2Ids), primaries(s.task3Ids));
      const prev = keep.get(sig);
      if (prev) {
        counts.setsMerged++;
        const months = newestFirst([...prev.monthsSeen, ...s.monthsSeen]);
        prev.monthsSeen = months;
        if (!dryRun) {
          await tx.update(tcfSpeakingSets).set({ monthsSeen: months, free: prev.free || s.free }).where(eq(tcfSpeakingSets.id, prev.id));
          await tx.delete(tcfSpeakingSets).where(eq(tcfSpeakingSets.id, s.id));
        }
        continue;
      }
      keep.set(sig, { ...s, signature: sig });
      if (sig !== s.signature) {
        counts.setsResigned++;
        if (!dryRun) await tx.update(tcfSpeakingSets).set({ signature: sig }).where(eq(tcfSpeakingSets.id, s.id));
      }
    }
  });

  const [{ n }] = await client`select count(*)::int as n from tcf_speaking_tasks where duplicate_of_id is null`;
  const [{ s }] = await client`select count(*)::int as s from tcf_speaking_sets`;
  console.log(`${dryRun ? "[dry run] " : ""}`, counts, `· primaries now ${n} · sets now ${s}`);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
