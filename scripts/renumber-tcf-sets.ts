/**
 * One-off (2026-11-29): split the TCF bank into free sets and a member bank.
 *
 *   listening 1–2   → free G-1, G-2
 *   listening 3–13  → member 1–11   (the série imports)
 *   listening 14–42 → deleted       (old bank, replaced by future série imports)
 *   reading 1–2     → free G-1, G-2
 *   reading 3–38,40 → member 1–37   (renumbered in order, so 40 becomes 37)
 *
 * Dry run by default; --write applies it in one transaction. It refuses to run unless the
 * sets are exactly in the pre-split shape, so a second run does nothing.
 * Back up first: npm run tcf:explain-export.
 *
 *   npx tsx scripts/renumber-tcf-sets.ts
 *   npx tsx scripts/renumber-tcf-sets.ts --write
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import postgres from "postgres";

type Skill = "listening" | "reading";
type SetRow = { id: string; skill: Skill; test_number: number; free: boolean };
type Plan = { id: string; skill: Skill; from: number; to: number | null; free: boolean };

const FREE = [1, 2];
const DELETE_LISTENING_FROM = 14;

function plan(sets: SetRow[]): Plan[] {
  const out: Plan[] = [];
  for (const skill of ["listening", "reading"] as const) {
    const rows = sets.filter((s) => s.skill === skill).sort((a, b) => a.test_number - b.test_number);
    let member = 0;
    for (const s of rows) {
      if (FREE.includes(s.test_number)) {
        out.push({ id: s.id, skill, from: s.test_number, to: s.test_number, free: true });
      } else if (skill === "listening" && s.test_number >= DELETE_LISTENING_FROM) {
        out.push({ id: s.id, skill, from: s.test_number, to: null, free: false });
      } else {
        out.push({ id: s.id, skill, from: s.test_number, to: ++member, free: false });
      }
    }
  }
  return out;
}

async function main() {
  const write = process.argv.includes("--write");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    await sql.begin(async (tx) => {
      const sets = await tx<SetRow[]>`select id, skill, test_number, free from tcf_sets`;
      if (sets.some((s) => s.free)) throw new Error("Some sets are already free — the split has run. Nothing to do.");
      const listening = sets.filter((s) => s.skill === "listening").map((s) => s.test_number).sort((a, b) => a - b);
      if (listening.length !== 42 || listening[0] !== 1 || listening[41] !== 42) {
        throw new Error(`Unexpected listening sets: ${listening.join(",")}`);
      }

      const steps = plan(sets);
      const doomed = steps.filter((p) => p.to === null).map((p) => p.id);
      const [deps] = await tx<{ questions: number; explained: number; attempts: number; exams: number; notes: number; occurrences: number; tutor: number }[]>`
        select
          (select count(*)::int from tcf_questions where set_id = any(${doomed})) as questions,
          (select count(*)::int from tcf_questions where set_id = any(${doomed}) and explanation is not null) as explained,
          (select count(*)::int from tcf_question_attempts a join tcf_questions q on q.id = a.question_id where q.set_id = any(${doomed})) as attempts,
          (select count(*)::int from tcf_attempts where set_id = any(${doomed})) as exams,
          (select count(*)::int from tcf_notes n join tcf_questions q on q.id = n.source_question_id where q.set_id = any(${doomed})) as notes,
          (select count(*)::int from vocabulary_occurrences o join tcf_questions q on q.id = o.tcf_question_id where q.set_id = any(${doomed})) as occurrences,
          (select count(*)::int from tcf_tutor_messages m join tcf_questions q on q.id = m.question_id where q.set_id = any(${doomed})) as tutor`;

      for (const skill of ["listening", "reading"] as const) {
        const rows = steps.filter((p) => p.skill === skill);
        const free = rows.filter((p) => p.free).map((p) => `${p.from}→G-${p.to}`);
        const member = rows.filter((p) => !p.free && p.to !== null);
        const gone = rows.filter((p) => p.to === null).map((p) => p.from);
        console.log(`\n${skill}: free ${free.join(", ")}`);
        console.log(`  member ${member.length} sets: ${member.map((p) => `${p.from}→${p.to}`).join(", ")}`);
        if (gone.length) console.log(`  delete ${gone.length} sets: ${gone[0]}–${gone[gone.length - 1]}`);
      }
      console.log("\nDeleted with them:", deps);

      if (!write) {
        console.log("\nDry run — nothing written. Re-run with --write.");
        return;
      }

      await tx`delete from tcf_sets where id = any(${doomed})`;
      // Free first, then member sets in ascending order: each new (skill, free, number) is unused by then.
      for (const p of steps.filter((s) => s.free)) {
        await tx`update tcf_sets set free = true where id = ${p.id}`;
      }
      for (const p of steps.filter((s) => !s.free && s.to !== null).sort((a, b) => a.from - b.from)) {
        await tx`update tcf_sets set test_number = ${p.to!}, title = ${`${p.skill === "reading" ? "Compréhension écrite" : "Compréhension orale"} test ${p.to}`} where id = ${p.id}`;
        await tx`update tcf_attempts set test_number = ${p.to!} where set_id = ${p.id}`;
      }
      // Notebook cards keep a locator string; rebuild it from the question's new set.
      await tx`
        update tcf_notes n
        set source_locator = (case when s.skill = 'reading' then 'CE' else 'CO' end)
          || '-' || (case when s.free then 'G' else 'T' end) || s.test_number || '-Q' || q.order_index
        from tcf_questions q join tcf_sets s on s.id = q.set_id
        where q.id = n.source_question_id`;

      const after = await tx<{ skill: Skill; free: boolean; sets: number; first: number; last: number; questions: number; explained: number }[]>`
        select s.skill, s.free, count(distinct s.id)::int as sets, min(s.test_number) as first, max(s.test_number) as last,
          count(q.id)::int as questions, count(q.explanation)::int as explained
        from tcf_sets s left join tcf_questions q on q.set_id = s.id
        group by s.skill, s.free order by s.skill, s.free desc`;
      console.log("\nAfter:");
      console.table(after);
    });
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
