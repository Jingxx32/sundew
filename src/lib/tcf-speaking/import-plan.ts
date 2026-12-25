import { jaccard } from "../tcf-writing/similarity";

export type SpeakingTache = 1 | 2 | 3;

export const SPEAKING_CONTAINMENT_THRESHOLD = 0.75;
export const SPEAKING_JACCARD_THRESHOLD: Record<SpeakingTache, number> = {
  1: 0.6,
  2: 0.6,
  3: 0.75,
};

/** Fewer words than this left after stripping means the closing phrase held the question. */
const MIN_KEPT_WORDS: Record<SpeakingTache, number> = { 1: 1, 2: 8, 3: 4 };

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Strip repetitive TCF speaking closing boilerplate before shingling so two distinct short
 * prompts don't merge solely on "Êtes-vous d'accord avec cette affirmation ? Pourquoi ?".
 * A prompt whose question comes after such a phrase ("Selon vous, pourquoi…") is kept whole.
 */
export function speakingMatchText(tache: SpeakingTache, promptFr: string): string {
  const full = normalize(promptFr);
  let t = full;
  if (tache === 3) {
    t = t
      .replace(
        /\b(etes vous d accord|qu en pensez vous|que pensez vous de cette affirmation|donnez votre avis|justifiez votre reponse|expliquez pourquoi|partagez vous cet avis|qu en dites vous)\b.*$/g,
        "",
      )
      .replace(/\bpourquoi\s*$/, "")
      .trim();
  } else if (tache === 2) {
    t = t.replace(/\b(vous me posez des questions|posez moi des questions|vous m interrogez)\b.*$/g, "").trim();
  }
  return t.split(" ").length >= MIN_KEPT_WORDS[tache] ? t : full;
}

function shingles(text: string): Set<string> {
  const words = text.split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + 2 < words.length; i++) out.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  if (words.length < 3) out.add(words.join(" "));
  return out;
}

function containment(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  if (small.size < 4) return [...small].join() === [...large].join() ? 1 : 0;
  let shared = 0;
  for (const s of small) if (large.has(s)) shared++;
  return shared / small.size;
}

/**
 * For each incoming task, find the existing row of the same Tâche it is a copy of,
 * or null for a new task. Re-imports reuse rows so user history survives.
 */
export function matchSpeakingTasks(
  existing: Array<{ id: string; tache: SpeakingTache; matchText: string }>,
  incoming: Array<{ key: string; tache: SpeakingTache; matchText: string }>,
): Map<string, string | null> {
  const rows = existing.map((row) => ({ ...row, sh: shingles(row.matchText) }));
  const plan = new Map<string, string | null>();
  for (const task of incoming) {
    const sh = shingles(task.matchText);
    const minJaccard = SPEAKING_JACCARD_THRESHOLD[task.tache];
    let best: { id: string; score: number; overlap: number } | null = null;
    for (const row of rows) {
      if (row.tache !== task.tache) continue;
      const score = containment(sh, row.sh);
      const overlap = jaccard(sh, row.sh);
      if (score < SPEAKING_CONTAINMENT_THRESHOLD || overlap < minJaccard) continue;
      if (!best || score > best.score || (score === best.score && overlap > best.overlap)) {
        best = { id: row.id, score, overlap };
      }
    }
    plan.set(task.key, best?.id ?? null);
  }
  return plan;
}

export function setSignature(task2Ids: string[], task3Ids: string[]): string {
  return `${[...task2Ids].sort().join(",")}|${[...task3Ids].sort().join(",")}`;
}

/** Pick two newest sets from two different months for guests. */
export function pickFreeSpeakingSets(sets: Array<{ key: string; month: string }>): string[] {
  const sorted = [...sets].sort((a, b) => b.month.localeCompare(a.month) || a.key.localeCompare(b.key));
  const picked: typeof sorted = [];
  for (const set of sorted) {
    if (picked.length === 2) break;
    if (picked.some((p) => p.month === set.month)) continue;
    picked.push(set);
  }
  return picked.map((set) => set.key);
}
