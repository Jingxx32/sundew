/**
 * The AI step of the dictionary: learner examples, collocations, synonyms and a
 * sense order, grounded on the entry's Wiktionary senses. Pure: the scripts call the model.
 */
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import type { DictAiExtras, DictSense } from "./types";

/** Output cap per entry: a full answer is ~300 tokens; this bounds a runaway answer's cost. */
export const FILL_MAX_TOKENS = 900;

// Structured-output shape for the API (no min/max: strict JSON schema rejects them);
// parseFill applies the real limits.
const PairFormat = z.object({ fr: z.string(), en: z.string().nullable() });
export const FILL_RESPONSE_FORMAT = zodResponseFormat(
  z.object({ mainSense: z.number().int(), examples: z.array(PairFormat), collocations: z.array(PairFormat), synonyms: z.array(z.string()) }),
  "dictionary_extras",
);

const Pair = z.object({ fr: z.string().min(1), en: z.string().min(1).nullable() });
/** What the model returns; `senseOrder` is derived from `mainSense` (a full order made Flash loop). */
export const AiAnswerSchema = z.object({
  mainSense: z.number().int(),
  examples: z.array(Pair).min(1).max(3),
  collocations: z.array(Pair).max(4),
  synonyms: z.array(z.string().min(1)).max(5),
});

const SYSTEM = `You add learner material to a French dictionary entry for an English-speaking TCF Canada learner (A2–C1).
You get the lemma, its part of speech and its senses from Wiktionary. Return JSON with exactly these keys:
- "mainSense": the index of the single most common modern sense (one number).
- "examples": 1–3 new sentences — natural, everyday French a learner would meet, each with an English translation: [{"fr": "...", "en": "..."}]. Write new sentences; do not quote books, exams or other sources.
- "collocations": 0–4 genuine high-frequency phrases built with the word, each with English: [{"fr": "...", "en": "..."}].
- "synonyms": 0–5 real French synonyms for the senses given.
Do not invent meanings that are not in the senses given. Use only the senses listed.`;

export function buildFillMessages(entry: {
  lemma: string;
  pos: string;
  gender: string | null;
  senses: DictSense[];
}): { role: "system" | "user"; content: string }[] {
  const senses = entry.senses.map((s, i) => `${i}. ${s.gloss}${s.tags.length ? ` (${s.tags.join(", ")})` : ""}`).join("\n");
  const head = `${entry.lemma} — ${entry.pos}${entry.gender ? `, ${entry.gender}` : ""}`;
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: `${head}\nSenses:\n${senses}` },
  ];
}

export function parseFill(raw: string, senseCount: number): DictAiExtras | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = AiAnswerSchema.safeParse(json);
  if (!parsed.success) return null;
  const { mainSense, ...rest } = parsed.data;
  const all = Array.from({ length: senseCount }, (_, i) => i);
  const senseOrder = mainSense >= 0 && mainSense < senseCount ? [mainSense, ...all.filter((i) => i !== mainSense)] : all;
  return { senseOrder, ...rest };
}

const LEVEL_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** Round-robin over TCF levels (A1→C2, then unlevelled), alternating parts of speech within a level. */
export function pickPilot<T extends { tcfFirstLevel: string | null; pos: string }>(rows: T[], size: number): T[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const key = r.tcfFirstLevel ?? "~";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const queues = [...groups.entries()]
    .sort(([a], [b]) => (LEVEL_ORDER.indexOf(a) + 1 || 99) - (LEVEL_ORDER.indexOf(b) + 1 || 99))
    .map(([, group]) => interleaveByPos(group));
  const picked: T[] = [];
  while (picked.length < size && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift();
      if (next && picked.length < size) picked.push(next);
    }
  }
  return picked;
}

function interleaveByPos<T extends { pos: string }>(group: T[]): T[] {
  const byPos = new Map<string, T[]>();
  for (const r of group) byPos.set(r.pos, [...(byPos.get(r.pos) ?? []), r]);
  const lanes = [...byPos.values()];
  const out: T[] = [];
  while (lanes.some((l) => l.length > 0)) for (const l of lanes) { const x = l.shift(); if (x) out.push(x); }
  return out;
}
