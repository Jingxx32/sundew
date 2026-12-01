/**
 * Import TCF Compréhension orale tests from the per-question "série" material.
 * Each source test is one folder (name starts with `CO_test<N>`), holding, at any depth:
 *   - one PDF: `Question N :` blocks (options printed for dialogue questions only)
 *     and the answer key at the end (`11-15 AABAA` lines)
 *   - `*_Q<NN>.mp3`: the recording for each question
 * Cleaner recordings of the same clips may sit in a folder named `第<N>套` or `test<N>`
 * anywhere under --src (e.g. `new-audio/第14套/Q01.mp3`); they replace `*_Q<NN>.mp3`.
 *   - `*_Q<NN>.txt` (or `.docx` when the txt is missing): a machine transcript; the
 *     options of image and spoken-option questions exist only here
 * A test's PDF images are its image questions, in order: images 1…k are Q1…Qk.
 * Options a transcript lost are supplied by scripts/.tcf-cache/listening-option-fixes.json.
 *
 * Source test N becomes member listening test N (free sets G-1, G-2 are separate and untouched).
 * With --free, folders named `CO_gratuit<N>` replace free set G-N instead (media under
 * listening/free/test<N>/, fixes keyed "G-<N>"):
 *   npx tsx scripts/import-tcf-listening-series.ts --src <dir> --tests 1-2 --free
 *
 * Dry run by default: parses everything and prints a report, writes nothing.
 *   npx tsx scripts/import-tcf-listening-series.ts --src <dir> --tests 1-11
 *   npx tsx scripts/import-tcf-listening-series.ts --src <dir> --tests 1-11 --show 3
 * The DB is production, so put the media on R2 before writing the DB:
 * --media-only copies each ready test's media to public/media/tcf/listening/member/test<N>/
 * (upload that folder to R2 under the same key); --write then copies media again and replaces
 * member listening test N: its questions are deleted and re-inserted (explanations and
 * attempts on them go too).
 *   npx tsx scripts/import-tcf-listening-series.ts --src <dir> --tests 1-11 --media-only
 *   npx tsx scripts/import-tcf-listening-series.ts --src <dir> --tests 1-11 --write
 * Tests 1–11 were first imported (before 2026-11-29) as DB tests 3–13 with media under
 * listening/test3 … test13; those stored paths keep working until a test is re-imported.
 *
 * Needs poppler (pdftotext, pdfimages); .docx transcripts use macOS textutil.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { execFileSync } from "child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "fs";
import os from "os";
import path from "path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, isNotNull, count } from "drizzle-orm";
import { tcfQuestions, tcfSets } from "../src/lib/db/schema";
import { getLevel } from "../src/lib/tcf/parse";

type QType = "image" | "spoken_options" | "dialogue";

/** The instruction texts already stored for these types (same characters, incl. ʼ). */
const QUESTION_TEXT: Record<QType, string> = {
  image: "Ecoutez les 4 propositions, choisissez celle qui correspond à lʼimage.",
  spoken_options: "Ecoutez lʼextrait sonore et les 4 propositions, choisissez la bonne réponse",
  dialogue: "Ecoutez le document sonore et la question, choisissez la bonne réponse :",
};

const QUESTIONS_PER_TEST = 39;
const LETTERS = ["A", "B", "C", "D"] as const;

// ── Args ─────────────────────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const get = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const src = get("--src");
  const tests = get("--tests");
  if (args.includes("--offset")) throw new Error("--offset is gone: source test N is member test N.");
  if (!src || !tests) {
    throw new Error("Usage: --src <dir> --tests 1-11 [--show N] [--media-only | --write]");
  }
  const [from, to = from] = tests.split("-").map((n) => parseInt(n, 10));
  return {
    src,
    from,
    to,
    show: parseInt(get("--show") ?? "0", 10),
    write: args.includes("--write"),
    mediaOnly: args.includes("--media-only"),
    free: args.includes("--free"),
  };
}

// ── Source discovery ─────────────────────────────────────────────────────────

/** Outermost folders named `CO_test<N>…` (or `CO_gratuit<N>…` when free) under `root`, by source test number. */
function findTestFolders(root: string, free: boolean): Map<number, string> {
  const pattern = free ? /^CO_gratuit0*(\d+)(?:_|$)/i : /^CO_test0*(\d+)(?:_|$)/i;
  const found = new Map<number, string>();
  const walk = (dir: string, depth: number) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (!statSync(full).isDirectory()) continue;
      const m = name.match(pattern);
      if (m) {
        const n = parseInt(m[1], 10);
        if (found.has(n)) throw new Error(`Two folders for test ${n}: ${found.get(n)} and ${full}`);
        found.set(n, full);
      } else if (depth < 2) {
        walk(full, depth + 1);
      }
    }
  };
  walk(root, 0);
  return found;
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

// ── PDF ──────────────────────────────────────────────────────────────────────

type PdfQuestion = { printedOptions: string[] | null };

function pdfText(pdf: string, page?: number): string {
  const pageArgs = page ? ["-f", String(page), "-l", String(page)] : [];
  return execFileSync("pdftotext", [...pageArgs, pdf, "-"], { encoding: "utf8" }).normalize("NFC");
}

const HEADER = /^\s*Question\s*0*(\d+)\s*:/gm;

function parsePdf(pdf: string) {
  const text = pdfText(pdf);
  const heads = [...text.matchAll(HEADER)];
  const questions = new Map<number, PdfQuestion>();
  heads.forEach((m, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].index! : text.length;
    const block = text.slice(m.index! + m[0].length, end);
    const opts = [...block.matchAll(/^\s*[-•]?\s*([A-D])[.)]\s*(.+?)\s*$/gm)];
    const letters = opts.map((o) => o[1]).join("");
    questions.set(parseInt(m[1], 10), {
      printedOptions: letters === "ABCD" ? opts.map((o) => o[2].trim()) : null,
    });
  });

  // Answer key: "11-15 AABAA" — letters start at the range's first number.
  const answers = new Map<number, number>();
  for (const k of text.matchAll(/^\s*(\d+)-(\d+)\s+([A-D]+)\s*$/gm)) {
    const start = parseInt(k[1], 10);
    [...k[3]].forEach((letter, j) => answers.set(start + j, LETTERS.indexOf(letter as never)));
  }

  // Embedded images, in content order, with their page.
  const imageRows = execFileSync("pdfimages", ["-list", pdf], { encoding: "utf8" })
    .split("\n")
    .slice(2)
    .map((l) => l.trim().split(/\s+/))
    .filter((cols) => cols[2] === "image");
  const imagePages = imageRows.map((cols) => parseInt(cols[0], 10));

  // The page each question header sits on (only needed for image questions).
  const headerPage = new Map<number, number>();
  for (const page of new Set(imagePages)) {
    for (const m of pdfText(pdf, page).matchAll(HEADER)) headerPage.set(parseInt(m[1], 10), page);
  }
  return { questions, answers, imagePages, headerPage };
}

// ── Transcripts ──────────────────────────────────────────────────────────────

function readTranscript(file: string): string {
  if (file.endsWith(".docx")) {
    return execFileSync("textutil", ["-convert", "txt", "-stdout", file], { encoding: "utf8" });
  }
  return readFileSync(file, "utf8");
}

/** Credit lines Whisper invents at the end of a clip; they are never spoken in the recording. */
const WHISPER_CREDIT = /amara\.org|^[-–—]?\s*Sous-titr(?:age|es)\b|^Merci d['ʼ’]avoir regardé cette vidéo/i;

/** Trimmed, non-empty lines without Whisper's subtitle credits or leading instructions. */
function cleanLines(raw: string): string[] {
  const lines = raw
    .normalize("NFC")
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !WHISPER_CREDIT.test(l));
  const instruction = /^(Question\s*\d+\s*[.:]?|[ÉE]coutez\b.*|Choisissez\b.*|Regardez l['ʼ’]image\b.*)$/i;
  while (lines.length && instruction.test(lines[0])) lines.shift();
  // "Question 6 Tu viens ce soir ?": the number shares a line with the first sentence.
  if (lines.length) lines[0] = lines[0].replace(/^Question\s*\d+\s*[.:]?\s+/i, "");
  return lines;
}

/** "A Oui, …" … "D …": labels written without a period, dropped when all four are there in order. */
const stripBareLabels = (opts: string[]) =>
  opts.every((o, i) => o.startsWith(`${LETTERS[i]} `)) ? opts.map((o) => o.slice(2)) : opts;

type OptionParse = {
  stem: string[];
  options: string[] | null;
  how: "labelled" | "inferred" | "failed";
  eAsD?: boolean;
};

/**
 * Finds options A–D in transcript lines. Labels appear as "A. text", "A." or "A" alone
 * (text on the next line), or several on one line ("A. x B. y"). The first A, B, C, D in
 * order win; Whisper often repeats options after D, and those repeats are ignored.
 * Whisper sometimes hears the "D." label as "E.", which is read as D when D is next.
 * Without any label, the last four lines are taken as options ("inferred").
 */
function extractOptions(lines: string[], type: QType): OptionParse {
  const tokens: Array<{ label: string | null; text: string }> = [];
  for (const line of lines) {
    for (const seg of line.split(/\s+(?=[A-E][.)](?:\s|$))/)) {
      const m = seg.match(/^([A-E])(?:[.)]\s*|$)(.*)$/);
      tokens.push(m ? { label: m[1], text: m[2].trim() } : { label: null, text: seg });
    }
  }

  const stem: string[] = [];
  const options: string[] = [];
  let pending = false;
  let eAsD = false;
  for (const t of tokens) {
    const expected = LETTERS[options.length + (pending ? 1 : 0)];
    const label = t.label === "E" && expected === "D" ? "D" : t.label;
    if (label) {
      if (options.length === 4) break; // repeats after D
      if (label !== expected || pending) continue; // out-of-order repeat
      if (t.label === "E") eAsD = true;
      if (t.text) options.push(t.text);
      else pending = true;
    } else if (pending) {
      options.push(t.text);
      pending = false;
    } else if (options.length === 0) {
      stem.push(t.text);
    } else if (options.length < 4) {
      options[options.length - 1] += ` ${t.text}`; // an option wrapped onto two lines
    } else {
      break;
    }
  }
  if (options.length === 4) return { stem, options, how: "labelled", eAsD };

  const anyLabel = tokens.some((t) => t.label);
  if (!anyLabel) {
    if (type === "image" && lines.length === 4) return { stem: [], options: stripBareLabels(lines), how: "inferred" };
    if (type === "spoken_options" && lines.length >= 5) {
      return { stem: lines.slice(0, -4), options: stripBareLabels(lines.slice(-4)), how: "inferred" };
    }
  }
  return { stem: anyLabel ? stem : lines, options: null, how: "failed" };
}

// ── Build one test ───────────────────────────────────────────────────────────

type Built = {
  orderIndex: number;
  level: ReturnType<typeof getLevel>;
  type: QType;
  questionText: string;
  options: string[];
  answer: number;
  transcript: string | null;
  audioSource: string;
  imageIndex: number | null; // 0-based PDF image
};

type TestReport = {
  sourceNumber: number;
  folder: string;
  serie: string | null;
  pdf: string;
  questions: Built[];
  errors: string[]; // block --write for this test
  warnings: string[]; // worth a look, do not block
};

/**
 * Hand-checked corrections: { "<source test>": { "<question>": { options?, stem?, audio? } } }.
 * `options` replaces what the transcript gave (image and spoken questions), `stem` the
 * sentence of a spoken question, and `audio: "original"` keeps the original *_Q<NN>.mp3
 * when the replacement recording turned out to be another question or cut short.
 * Kept in the gitignored cache because it quotes exam content.
 */
type Fix = { options?: string[]; stem?: string; audio?: "original" };
const FIXES_FILE = path.join("scripts", ".tcf-cache", "listening-option-fixes.json");

function loadFixes(): Record<string, Record<string, Fix>> {
  if (!existsSync(FIXES_FILE)) return {};
  const raw = JSON.parse(readFileSync(FIXES_FILE, "utf8")) as Record<string, unknown>;
  const out: Record<string, Record<string, Fix>> = {};
  for (const [test, byQ] of Object.entries(raw)) {
    if (test.startsWith("_")) continue;
    for (const [q, fix] of Object.entries(byQ as Record<string, Fix>)) {
      if (fix.options && (!Array.isArray(fix.options) || fix.options.length !== 4)) {
        throw new Error(`${FIXES_FILE}: test ${test} Q${q} needs exactly 4 options`);
      }
      if (!fix.options && !fix.stem && fix.audio !== "original") {
        throw new Error(`${FIXES_FILE}: test ${test} Q${q} has nothing to fix`);
      }
    }
    out[test] = byQ as Record<string, Fix>;
  }
  return out;
}

/** Folders named `第<N>套` or `test<N>` anywhere under `root`: replacement recordings for source test N. */
function findReplacementDirs(root: string): Map<number, string[]> {
  const found = new Map<number, string[]>();
  const walk = (dir: string, depth: number) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (!statSync(full).isDirectory()) continue;
      const m = name.normalize("NFC").match(/^(?:第0*(\d+)套|test0*(\d+))$/i);
      if (m) {
        const n = parseInt(m[1] ?? m[2], 10);
        found.set(n, [...(found.get(n) ?? []), full]);
      } else if (depth < 3) {
        walk(full, depth + 1);
      }
    }
  };
  walk(root, 0);
  return found;
}

/** A spoken question's lines before a short "Question N" marker belong to the previous clip. */
function dropBeforeMarker(stem: string[]): string[] {
  let last = -1;
  stem.forEach((l, i) => {
    if (l.length <= 40 && /\bquestion\b/i.test(l) && !/\?\s*$/.test(l)) last = i;
  });
  return stem.slice(last + 1);
}

function buildTest(
  sourceNumber: number,
  folder: string,
  fixes: Record<string, Fix>,
  replacementDirs: string[] = [],
): TestReport {
  const files = listFiles(folder);
  const errors: string[] = [];
  const warnings: string[] = [];
  const pdfs = files.filter((f) => f.toLowerCase().endsWith(".pdf"));
  const serie = files.map((f) => path.basename(f).match(/serie\s*(\d+)/i)?.[1]).find(Boolean) ?? null;
  const base: TestReport = { sourceNumber, folder, serie, pdf: pdfs[0] ?? "", questions: [], errors, warnings };
  if (pdfs.length !== 1) {
    errors.push(`expected 1 PDF, found ${pdfs.length}`);
    return base;
  }

  const perQuestion = (q: number, ext: string) =>
    files.find((f) => new RegExp(`_Q${String(q).padStart(2, "0")}\\.${ext}$`, "i").test(path.basename(f)));
  const replacementAudio = (q: number) => {
    const found = replacementDirs
      .map((d) => path.join(d, `Q${String(q).padStart(2, "0")}.mp3`))
      .filter((f) => existsSync(f));
    if (found.some((f) => !readFileSync(f).equals(readFileSync(found[0])))) {
      errors.push(`Q${q}: replacement recordings differ between ${found.map((f) => path.dirname(f)).join(" and ")}`);
    }
    return found[0];
  };
  const replaced: number[] = [];
  const keptOriginal: number[] = [];

  const { questions: pdfQs, answers, imagePages, headerPage } = parsePdf(pdfs[0]);
  if (pdfQs.size !== QUESTIONS_PER_TEST) errors.push(`PDF has ${pdfQs.size} question headers, expected ${QUESTIONS_PER_TEST}`);
  if (answers.size !== QUESTIONS_PER_TEST) errors.push(`answer key has ${answers.size} answers, expected ${QUESTIONS_PER_TEST}`);

  const imageCount = imagePages.length;
  imagePages.forEach((page, i) => {
    const hp = headerPage.get(i + 1);
    if (hp !== page) warnings.push(`Q${i + 1}: image ${i + 1} is on page ${page} but the question header is on page ${hp ?? "?"}`);
  });

  for (let q = 1; q <= QUESTIONS_PER_TEST; q++) {
    const pdfQ = pdfQs.get(q);
    const answer = answers.get(q);
    const fix = fixes[q];
    let replacement: string | undefined = replacementAudio(q);
    if (replacement && fix?.audio === "original") {
      keptOriginal.push(q);
      replacement = undefined;
    }
    if (replacement) replaced.push(q);
    const audio = replacement ?? perQuestion(q, "mp3");
    const transcriptFile = perQuestion(q, "txt") ?? perQuestion(q, "docx");
    if (!audio) errors.push(`Q${q}: no mp3`);
    if (answer === undefined) errors.push(`Q${q}: no answer in the key`);
    if (transcriptFile?.endsWith(".docx")) warnings.push(`Q${q}: transcript read from .docx (no .txt)`);
    const lines = transcriptFile ? cleanLines(readTranscript(transcriptFile)) : [];

    const type: QType = q <= imageCount ? "image" : pdfQ?.printedOptions ? "dialogue" : "spoken_options";
    if (type === "image" && pdfQ?.printedOptions) warnings.push(`Q${q}: image question also has printed options in the PDF`);

    let options: string[] | null = null;
    let transcript: string | null = null;
    if (type === "dialogue") {
      options = pdfQ!.printedOptions;
      transcript = lines.join("\n") || null;
      if (!transcript) warnings.push(`Q${q}: dialogue with no transcript`);
    } else if (fix?.options) {
      const parsed = extractOptions(lines, type);
      options = fix.options;
      transcript = type === "spoken_options" ? fix.stem ?? (dropBeforeMarker(parsed.stem).join("\n") || null) : null;
      warnings.push(`Q${q}: options${fix.stem ? " and sentence" : ""} from the fixes file`);
    } else {
      if (!transcriptFile) errors.push(`Q${q}: ${type} question has no transcript, so no options`);
      const parsed = extractOptions(lines, type);
      options = parsed.options;
      transcript = type === "spoken_options" ? fix?.stem ?? (dropBeforeMarker(parsed.stem).join("\n") || null) : null;
      if (fix?.stem) warnings.push(`Q${q}: sentence from the fixes file`);
      if (parsed.how === "failed" && transcriptFile) {
        errors.push(`Q${q}: could not find 4 options in ${path.basename(transcriptFile)}`);
      }
      if (parsed.how === "inferred") warnings.push(`Q${q}: options had no A–D labels; took the last 4 lines`);
      if (parsed.eAsD) warnings.push(`Q${q}: read option label "E." as "D."`);
      if (type === "spoken_options" && !transcript) warnings.push(`Q${q}: spoken question with no sentence before the options`);
    }

    if (options && audio && answer !== undefined) {
      base.questions.push({
        orderIndex: q,
        level: getLevel(q),
        type,
        questionText: QUESTION_TEXT[type],
        options,
        answer,
        transcript,
        audioSource: audio,
        imageIndex: type === "image" ? q - 1 : null,
      });
    }
  }
  if (replaced.length) {
    const kept = QUESTIONS_PER_TEST - replaced.length;
    warnings.push(
      `audio: ${replaced.length}/${QUESTIONS_PER_TEST} from ${replacementDirs.map((d) => path.basename(d)).join(", ")}` +
        (kept ? `; the original *_Q<NN>.mp3 for the other ${kept}` : ""),
    );
  }
  if (keptOriginal.length) warnings.push(`audio: original kept for Q${keptOriginal.join(", Q")} (fixes file)`);
  return base;
}

// ── Write ────────────────────────────────────────────────────────────────────

// Member and free media live under member/ and free/, so they never share a folder
// with each other or with the first free import (listening/test<N>, audio/test<N>).
const bank = (free: boolean) => (free ? "free" : "member");
const mediaDir = (dbTest: number, free: boolean) =>
  path.join(process.cwd(), "public", "media", "tcf", "listening", bank(free), `test${dbTest}`);
const mediaPath = (dbTest: number, free: boolean, q: number, ext: string) =>
  `/media/tcf/listening/${bank(free)}/test${dbTest}/q${String(q).padStart(2, "0")}.${ext}`;
const setLabel = (dbTest: number, free: boolean) => (free ? `free listening set G-${dbTest}` : `member listening test ${dbTest}`);

function copyMedia(report: TestReport, dbTest: number, free: boolean): Map<number, { audio: string; image: string | null }> {
  const dir = mediaDir(dbTest, free);
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(path.join(os.tmpdir(), "tcf-img-"));
  const out = new Map<number, { audio: string; image: string | null }>();
  try {
    execFileSync("pdfimages", ["-all", report.pdf, path.join(tmp, "img")]);
    const extracted = readdirSync(tmp).sort();
    for (const q of report.questions) {
      const audio = mediaPath(dbTest, free, q.orderIndex, "mp3");
      copyFileSync(q.audioSource, path.join(process.cwd(), "public", audio));
      let image: string | null = null;
      if (q.imageIndex !== null) {
        const file = extracted[q.imageIndex];
        const ext = path.extname(file).slice(1);
        image = mediaPath(dbTest, free, q.orderIndex, ext);
        copyFileSync(path.join(tmp, file), path.join(process.cwd(), "public", image));
      }
      out.set(q.orderIndex, { audio, image });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return out;
}

async function writeTest(db: ReturnType<typeof drizzle>, report: TestReport, dbTest: number, free: boolean) {
  const media = copyMedia(report, dbTest, free);
  const title = `Compréhension orale test ${dbTest}`;
  const source = free
    ? `${path.basename(report.folder)} (free set G-${dbTest})`
    : `Série ${report.serie ?? "?"} (source test ${report.sourceNumber})`;
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: tcfSets.id })
      .from(tcfSets)
      .where(and(eq(tcfSets.testNumber, dbTest), eq(tcfSets.free, free), eq(tcfSets.skill, "listening")))
      .limit(1);
    let setId: string;
    if (existing) {
      setId = existing.id;
      await tx.delete(tcfQuestions).where(eq(tcfQuestions.setId, setId));
      await tx.update(tcfSets).set({ title, source }).where(eq(tcfSets.id, setId));
    } else {
      [{ id: setId }] = await tx
        .insert(tcfSets)
        .values({ testNumber: dbTest, skill: "listening", free, title, source })
        .returning({ id: tcfSets.id });
    }
    await tx.insert(tcfQuestions).values(
      report.questions.map((q) => ({
        setId,
        orderIndex: q.orderIndex,
        level: q.level,
        type: q.type,
        questionText: q.questionText,
        options: q.options,
        answer: q.answer,
        transcript: q.transcript,
        audioPath: media.get(q.orderIndex)!.audio,
        imagePath: media.get(q.orderIndex)!.image,
      })),
    );
  });
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const { src, from, to, show, write, mediaOnly, free } = parseArgs();
  if (write && mediaOnly) throw new Error("Pass --media-only or --write, not both.");
  const folders = findTestFolders(src, free);
  const fixes = loadFixes();
  const replacementDirs = free ? new Map<number, string[]>() : findReplacementDirs(src);
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client);

  let ready = 0;
  let blocked = 0;
  let written = 0;
  for (let n = from; n <= to; n++) {
    const folder = folders.get(n);
    const dbTest = n;
    if (!folder) {
      console.log(`\n✗ source test ${n}: no CO_${free ? "gratuit" : "test"}${n} folder under ${src}`);
      blocked++;
      continue;
    }
    const r = buildTest(n, folder, fixes[free ? `G-${n}` : String(n)] ?? {}, replacementDirs.get(n));
    const byType = (t: QType) => r.questions.filter((q) => q.type === t).length;
    const [current] = await db
      .select({ id: tcfSets.id, source: tcfSets.source })
      .from(tcfSets)
      .where(and(eq(tcfSets.testNumber, dbTest), eq(tcfSets.free, free), eq(tcfSets.skill, "listening")))
      .limit(1);
    const [{ explained }] = current
      ? await db
          .select({ explained: count() })
          .from(tcfQuestions)
          .where(and(eq(tcfQuestions.setId, current.id), isNotNull(tcfQuestions.explanation)))
      : [{ explained: 0 }];

    const ok = r.errors.length === 0 && r.questions.length === QUESTIONS_PER_TEST;
    console.log(
      `\n${ok ? "✓" : "✗"} source test ${n} (série ${r.serie ?? "?"}) → ${setLabel(dbTest, free)}` +
        ` [now: ${current ? `${current.source ?? "no source"}, ${explained} explanations` : "empty"}]`,
    );
    console.log(
      `   ${r.questions.length}/${QUESTIONS_PER_TEST} questions · image ${byType("image")} · spoken ${byType("spoken_options")}` +
        ` · dialogue ${byType("dialogue")} · key ${r.questions.map((q) => LETTERS[q.answer]).join("")}`,
    );
    for (const e of r.errors) console.log(`   ERROR ${e}`);
    for (const w of r.warnings) console.log(`   note  ${w}`);
    for (const q of r.questions.filter((q) => q.type !== "dialogue").slice(0, show)) {
      console.log(`   Q${q.orderIndex} ${q.type}${q.transcript ? ` — ${q.transcript.replace(/\n/g, " / ")}` : ""}`);
      q.options.forEach((o, i) => console.log(`      ${LETTERS[i]}${i === q.answer ? "*" : " "} ${o}`));
    }

    if (!ok) {
      blocked++;
      continue;
    }
    ready++;
    if (write) {
      await writeTest(db, r, dbTest, free);
      written++;
      console.log(`   written: ${setLabel(dbTest, free)}, media in ${path.relative(process.cwd(), mediaDir(dbTest, free))}`);
    } else if (mediaOnly) {
      const media = copyMedia(r, dbTest, free);
      written++;
      console.log(`   media: ${media.size} audio, ${[...media.values()].filter((m) => m.image).length} images in ${path.relative(process.cwd(), mediaDir(dbTest, free))}`);
    }
  }

  await client.end();
  console.log(
    `\n${write ? "WRITE" : mediaOnly ? "MEDIA ONLY" : "DRY RUN"}: ${to - from + 1} tests · ${ready} ready · ${blocked} blocked` +
      (write ? ` · ${written} written` : mediaOnly ? ` · media copied for ${written}, DB untouched` : " · nothing written"),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
