import type { Tache } from "./constants";
import { MATCH_THRESHOLD, containment, jaccard, shingles } from "./similarity";

/** The text a task is matched on: the prompt, or for Tâche 3 its two documents. */
export function matchText(task: { tache: Tache; fr: { prompt: string; document1?: string; document2?: string } }): string {
  return task.tache === 3 ? `${task.fr.document1 ?? ""} ${task.fr.document2 ?? ""}` : task.fr.prompt;
}

/**
 * For each incoming task, the existing row of the same Tâche it is a copy of (highest
 * containment at or above the threshold, ties to the closest copy), or null for a new task. Re-imports reuse rows
 * this way, so a reworded copy never splits a task's history.
 */
export function matchTasks(
  existing: Array<{ id: string; tache: Tache; matchText: string }>,
  incoming: Array<{ key: string; tache: Tache; matchText: string }>,
): Map<string, string | null> {
  const rows = existing.map((row) => ({ ...row, sh: shingles(row.matchText) }));
  const plan = new Map<string, string | null>();
  for (const task of incoming) {
    const sh = shingles(task.matchText);
    let best: { id: string; score: number; overlap: number } | null = null;
    for (const row of rows) {
      if (row.tache !== task.tache) continue;
      const score = containment(sh, row.sh);
      if (score < MATCH_THRESHOLD) continue;
      // A prompt contained in a longer one scores 1 against both: the closer copy wins.
      const overlap = jaccard(sh, row.sh);
      if (!best || score > best.score || (score === best.score && overlap > best.overlap)) best = { id: row.id, score, overlap };
    }
    plan.set(task.key, best?.id ?? null);
  }
  return plan;
}

/** The two sets guests get: newest translated sets, from two different months. */
export function pickFreeSets(sets: Array<{ key: string; month: string; translated: boolean }>): string[] {
  const sorted = sets
    .filter((set) => set.translated)
    .sort((a, b) => b.month.localeCompare(a.month) || a.key.localeCompare(b.key));
  const picked: typeof sorted = [];
  for (const set of sorted) {
    if (picked.length === 2) break;
    if (picked.some((p) => p.month === set.month)) continue;
    picked.push(set);
  }
  return picked.map((set) => set.key);
}
