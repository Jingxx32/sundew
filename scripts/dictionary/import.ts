/**
 * Import Wiktionary entries for every lemma in the TCF bank.
 *
 *   npm run dict:import -- --dry-run      # counts + samples, writes data/dictionary/unknown-words.txt
 *   npm run dict:import                   # writes dictionary_entries / dictionary_forms
 *   npm run dict:import -- --url <jsonl or jsonl.gz>
 *
 * Streams the kaikki.org French JSONL twice over HTTPS (pass 1 finds the lemmas the
 * bank needs, pass 2 keeps only those) — nothing is saved to disk. Writes happen in
 * one transaction after both passes, so a dropped download writes nothing. Re-running
 * updates Wiktionary fields and TCF stats but never AI extras.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { mkdirSync, writeFileSync } from "fs";
import { createInterface } from "readline";
import { Readable } from "stream";
import type { ReadableStream as WebReadableStream } from "stream/web";
import { createGunzip } from "zlib";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { inArray } from "drizzle-orm";

import * as schema from "../../src/lib/db/schema";
import { extractWords, type BankQuestion } from "../../src/lib/dictionary/bank-words";
import { entryKey, importConflictSet, matchBank, resolveRoots } from "../../src/lib/dictionary/match";
import { mergeDuplicateEntries, parseWiktionaryRecord, type EntryDraft, type FormDraft } from "../../src/lib/dictionary/wiktionary";

const DEFAULT_URL = "https://kaikki.org/dictionary/French/kaikki.org-dictionary-French.jsonl";
const CHUNK = 500;

async function* records(url: string): AsyncGenerator<unknown> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
  let input: NodeJS.ReadableStream = Readable.fromWeb(res.body as unknown as WebReadableStream<Uint8Array>);
  if (url.endsWith(".gz")) input = input.pipe(createGunzip());
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (line.trim()) yield JSON.parse(line);
  }
}


async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const urlFlag = args.indexOf("--url");
  const url = urlFlag >= 0 ? args[urlFlag + 1] : DEFAULT_URL;
  const started = Date.now();

  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client, { schema });
  try {
    const rows = await db
      .select({
        level: schema.tcfQuestions.level,
        questionText: schema.tcfQuestions.questionText,
        options: schema.tcfQuestions.options,
        passage: schema.tcfQuestions.passage,
        transcript: schema.tcfQuestions.transcript,
      })
      .from(schema.tcfQuestions);
    const questions: BankQuestion[] = rows.map((r) => ({
      level: r.level,
      texts: [r.questionText, ...(r.options ?? []), r.passage ?? "", r.transcript ?? ""],
    }));
    const bankWords = new Set(questions.flatMap((q) => extractWords(q.texts.join("\n"))));
    for (const w of [...bankWords]) if (w.includes("-")) w.split("-").filter(Boolean).forEach((p) => bankWords.add(p));
    console.log(`Bank: ${questions.length} questions, ${bankWords.size} distinct words`);

    // Pass 1: entry lemmas, form-of links, and the lemma/POS pairs bank words point at.
    const entryLemmas = new Set<string>();
    const edges = new Map<string, string[]>();
    const starts = new Set<string>();
    let read = 0;
    let skipped = 0;
    for await (const raw of records(url)) {
      read++;
      const parsed = parseWiktionaryRecord(raw);
      if (!parsed) { skipped++; continue; }
      if (parsed.entry) entryLemmas.add(`${parsed.entry.lemma}|${parsed.entry.pos}`);
      for (const f of parsed.forms) {
        const isLink = f.form !== f.lemma && (!parsed.entry || f.lemma !== parsed.entry.lemma);
        if (isLink) {
          const key = `${f.form}|${f.pos}`;
          const targets = edges.get(key) ?? [];
          if (!targets.includes(f.lemma)) edges.set(key, [...targets, f.lemma]);
        }
        if (bankWords.has(f.form)) starts.add(`${f.lemma}|${f.pos}`);
      }
      if (read % 100_000 === 0) console.log(`  pass 1: ${read} records`);
    }
    const needed = new Set([...starts].flatMap((k) => resolveRoots(k, edges, entryLemmas)));
    console.log(`Pass 1: ${read} records read, ${skipped} skipped, ${edges.size} form-of links, ${needed.size} lemma/POS pairs needed`);

    // Pass 2: entries of the needed lemmas, and every form re-pointed at its root lemma.
    const drafts: EntryDraft[] = [];
    const forms: FormDraft[] = [];
    for await (const raw of records(url)) {
      const parsed = parseWiktionaryRecord(raw);
      if (!parsed) continue;
      if (parsed.entry && needed.has(`${parsed.entry.lemma}|${parsed.entry.pos}`)) drafts.push(parsed.entry);
      for (const f of parsed.forms) {
        for (const root of resolveRoots(`${f.lemma}|${f.pos}`, edges, entryLemmas)) {
          if (needed.has(root)) forms.push({ ...f, lemma: root.slice(0, root.lastIndexOf("|")) });
        }
      }
    }
    const merged = mergeDuplicateEntries(drafts);
    const { stats, unknown, surfaces } = matchBank(questions, merged, forms);
    const entries = merged.filter((e) => stats.has(entryKey(e)));
    const lemmaPos = new Set(entries.map((e) => `${e.lemma}|${e.pos}`));
    const keptForms = forms.filter((f) => lemmaPos.has(`${f.lemma}|${f.pos}`));
    if (new Set(entries.map(entryKey)).size !== entries.length) throw new Error("Duplicate entry keys after merging");
    console.log(`Pass 2: ${drafts.length} entry records, ${merged.length} after merging case homographs, ${entries.length} with TCF stats kept, ${keptForms.length} forms kept`);
    console.log(`Bank words: ${bankWords.size - unknown.size} matched, ${unknown.size} unknown; ${surfaces.size} surface stats`);

    mkdirSync("data/dictionary", { recursive: true });
    writeFileSync(
      "data/dictionary/unknown-words.txt",
      [...unknown].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}\t${n}`).join("\n") + "\n",
    );

    if (dryRun) {
      const sample = [...entries].sort(() => Math.random() - 0.5).slice(0, 10);
      for (const e of sample) {
        console.log(JSON.stringify({ ...e, senses: e.senses.slice(0, 3), tcf: stats.get(entryKey(e)) ?? null }));
      }
      console.log(`Dry run: nothing written. Unknown words in data/dictionary/unknown-words.txt. ${((Date.now() - started) / 1000).toFixed(0)} s`);
      return;
    }

    const set = importConflictSet();
    let written = { entries: 0, forms: 0 };
    await db.transaction(async (tx) => {
      const ids = new Map<string, string>();
      for (let i = 0; i < entries.length; i += CHUNK) {
        const values = entries.slice(i, i + CHUNK).map((e) => {
          const s = stats.get(entryKey(e))!;
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { fromCapitalized, ...row } = e;
          return { ...row, tcfFirstLevel: s.firstLevel, tcfQuestionCount: s.questionCount };
        });
        const rows = await tx
          .insert(schema.dictionaryEntries)
          .values(values)
          .onConflictDoUpdate({
            target: [schema.dictionaryEntries.lemma, schema.dictionaryEntries.pos, schema.dictionaryEntries.etymology],
            set,
          })
          .returning({ id: schema.dictionaryEntries.id, lemma: schema.dictionaryEntries.lemma, pos: schema.dictionaryEntries.pos, etymology: schema.dictionaryEntries.etymology });
        for (const w of rows) ids.set(entryKey(w), w.id);
      }
      const idsByLemmaPos = new Map<string, string[]>();
      for (const e of entries) {
        const lp = `${e.lemma}|${e.pos}`;
        idsByLemmaPos.set(lp, [...(idsByLemmaPos.get(lp) ?? []), ids.get(entryKey(e))!]);
      }
      const allIds = [...ids.values()];
      for (let i = 0; i < allIds.length; i += CHUNK) {
        await tx.delete(schema.dictionaryForms).where(inArray(schema.dictionaryForms.entryId, allIds.slice(i, i + CHUNK)));
      }
      const formRows = new Map<string, { form: string; entryId: string; description: string }>();
      for (const f of keptForms) {
        for (const entryId of idsByLemmaPos.get(`${f.lemma}|${f.pos}`) ?? []) {
          formRows.set(`${f.form}|${entryId}|${f.description}`, { form: f.form, entryId, description: f.description });
        }
      }
      const rowsToInsert = [...formRows.values()];
      for (let i = 0; i < rowsToInsert.length; i += CHUNK * 2) {
        await tx.insert(schema.dictionaryForms).values(rowsToInsert.slice(i, i + CHUNK * 2)).onConflictDoNothing();
      }
      await tx.delete(schema.dictionarySurfaceStats);
      const surfaceRows = [...surfaces].map(([form, s]) => ({ form, firstLevel: s.firstLevel, questionCount: s.questionCount }));
      for (let i = 0; i < surfaceRows.length; i += CHUNK * 2) {
        await tx.insert(schema.dictionarySurfaceStats).values(surfaceRows.slice(i, i + CHUNK * 2));
      }
      written = { entries: ids.size, forms: rowsToInsert.length };
    });
    console.log(`Committed ${written.entries} entries, ${written.forms} forms`);
    console.log(`processed ${entries.length} / succeeded ${written.entries} / failed ${entries.length - written.entries} — ${((Date.now() - started) / 1000).toFixed(0)} s`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
