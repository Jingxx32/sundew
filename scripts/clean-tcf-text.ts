/**
 * Clean typography, capitalization, punctuation, OCR artifacts, and PDF hard line wraps
 * across TCF Listening and Reading questions (`question_text`, `options`, `transcript`,
 * `transcript_en`, and `passage`).
 *
 *   npx tsx scripts/clean-tcf-text.ts            # dry run — prints summary & sample diffs
 *   npx tsx scripts/clean-tcf-text.ts --apply    # backs up affected rows to data/ then writes
 *
 * Idempotent: running a second time after --apply finds 0 changes.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { closeUpTimes } from "../src/lib/tcf/tidy-ocr";

type Row = {
  id: string;
  skill: "listening" | "reading";
  free: boolean;
  testNumber: number;
  orderIndex: number;
  questionText: string;
  options: string[];
  transcript: string | null;
  transcriptEn: string | null;
  passage: string | null;
};

function lbl(r: Row): string {
  return `${r.skill === "reading" ? "CE" : "CO"}-${r.free ? "G" : "T"}${r.testNumber}-Q${r.orderIndex}`;
}

function capFirst(s: string): string {
  if (!s) return s;
  return s[0].toLocaleUpperCase("fr-FR") + s.slice(1);
}

function capFirstEn(s: string): string {
  if (!s) return s;
  return s[0].toUpperCase() + s.slice(1);
}

const LOWER_FR = /^[a-zàâäéèêëïîôöùûüÿçœæ]/;
const LOWER_EN = /^[a-z]/;
const END_PUNCT = /[.?!…»"”)\]]$/;
const OPTION_LINE_RE = /^([A-D][.)])\s+(.*)$/;
const QUESTION_HEADER_RE = /^Question\s+\d+\.?$/i;
const DIALOGUE_DASH_RE = /^[-–—]\s+/;
const SPEAKER_LINE_RE = /^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9.\s]{0,22}?)\s*:\s*(.*)$/;

function normalizeCommonPunctuationFr(text: string, collapseMultiSpace = true): string {
  let s = text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\u02BC/g, "'")
    // Full-width punctuation from CJK IMEs
    .replace(/\s*：\s*/g, " : ")
    .replace(/\s*？/g, " ?")
    .replace(/\s*！/g, " !")
    .replace(/，\s*/g, ", ")
    .replace(/。/g, ".")
    .replace(/\s*；\s*/g, " ; ")
    .replace(/（/g, "(")
    .replace(/）/g, ")");

  // Known domain/URL OCR commas
  s = s.replace(/\bwww,jardin,paris,fr\b/g, "www.jardin.paris.fr");
  s = s.replace(/\bobjetstrouvés,com\b/g, "objetstrouvés.com");

  // Stray spaces around apostrophes (avoid touching `qu' «` where a guillemet follows)
  s = s.replace(/\b([JjLlDdNnSsMmTtCc]|qu|Qu)[ \t]+(['’])[ \t]*(?=[A-Za-zÀ-ÿ])/g, "$1$2");
  s = s.replace(/\b([JjLlDdNnSsMmTtCc]|qu|Qu)(['’])[ \t]+(?=[A-Za-zÀ-ÿ])/g, "$1$2");

  // Stray horizontal space before comma or single period (keep ellipsis `...` and fill-in-the-blank `....`)
  s = s.replace(/([^\s.])[ \t]+,/g, "$1,");
  s = s.replace(/([^\s.])[ \t]+\.(?!\.)/g, "$1.");

  // Missing space after comma followed by a letter (skip decimals)
  s = s.replace(/,([A-Za-zÀ-ÿ])/g, ", $1");

  // French space before ? and !
  s = s.replace(/([^\s?!([{"«])[ \t]*([?!]+)/g, "$1 $2");

  // Clean trailing spaces per line
  s = s
    .split("\n")
    .map((line) => (collapseMultiSpace ? line.replace(/ {2,}/g, " ") : line).trimEnd())
    .join("\n");

  return s.trim();
}

function cleanQuestionText(r: Row): string {
  let s = r.questionText
    .replace(/[\u200B\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\u02BC/g, "'")
    .replace(/ {2,}/g, " ")
    .trim();

  if (r.skill === "listening") {
    s = s.replace(/^Ecoutez\b/, "Écoutez");
    if (s === "Écoutez l'extrait sonore et les 4 propositions, choisissez la bonne réponse") {
      s += ".";
    }
  } else {
    // Reading: French space before ?
    s = s.replace(/([^\s?!([{"«])\s*([?!]+)/g, "$1 $2");
  }

  return s;
}

function cleanOptions(r: Row): string[] {
  const tag = lbl(r);
  const cleaned = r.options.map((raw, idx) => {
    let s = normalizeCommonPunctuationFr(raw, true);

    // Strip stray OCR circled-C radio button artifact `@ `
    s = s.replace(/^@\s+/, "");

    // OCR pipe/l misreads for I / l'
    s = s.replace(/^1\|\s+/, "Il ");
    s = s.replace(/^ll\s+/, "Il ");
    s = s.replace(/^lls\s+/, "Ils ");
    s = s.replace(/^(?:Il|ll)(est|veut|montre|a|s'est)\b/, "Il $1");
    s = s.replace(/\bavec(le|la|les)\b/g, "avec $1");
    s = s.replace(/\|['’]\s*/g, "l'");
    s = s.replace(/\|\s+(élève\b)/g, "l'$1");
    s = s.replace(/\|"\s*/g, "l'");

    // Missing space after period followed by capital letter (e.g. `D'accord.Je`)
    s = s.replace(/\.([A-ZÀ-Ÿ])/g, ". $1");

    // Trailing comma instead of period
    if (/,$/.test(s)) {
      s = s.replace(/,$/, ".");
    }

    // Confirmed per-item OCR fixes
    if (s === "tllé permet là réauction qu gaspillage.") {
      s = "Elle permet la réduction du gaspillage.";
    }
    if (s === "Toumer un film.") {
      s = "Tourner un film.";
    }
    if (tag === "CO-T36-Q30" && idx === 0 && s === "l'aide à lutter efficacement contre la tristesse.") {
      s = "Il aide à lutter efficacement contre la tristesse.";
    }
    if (tag === "CO-T29-Q34" && idx === 3 && s === "importation de pieds de vigne") {
      s = "L'importation de pieds de vigne";
    }
    if (tag === "CE-T36-Q31" && idx === 0 && s === "la protection de la biodiversité.") {
      s = "À la protection de la biodiversité.";
    }

    return s;
  });

  // Capitalization:
  // - Listening: all options are standalone answers, so capitalize any lowercase start.
  // - Reading: only capitalize lowercase starts when at least one sibling option starts with uppercase
  //   (preserves intentional sentence-continuation stems like "Ses œuvres sont représentées...").
  const hasUpperSibling = cleaned.some((o) => /^[A-ZÀ-Ÿ]/.test(o));
  for (let i = 0; i < cleaned.length; i++) {
    if (LOWER_FR.test(cleaned[i]) && (r.skill === "listening" || hasUpperSibling)) {
      cleaned[i] = capFirst(cleaned[i]);
    }
  }

  // Inconsistent ending punctuation across the 4 options:
  // If any option ends with `.`/`?`/`!`, add `.` to the ones that miss it.
  const endsWithPunct = cleaned.map((o) => /[.?!…]$/.test(o));
  if (endsWithPunct.includes(true)) {
    for (let i = 0; i < cleaned.length; i++) {
      if (!endsWithPunct[i]) {
        cleaned[i] += ".";
      }
    }
  }

  // CO-T9-Q4 & CO-T23-Q4: complete sentences in spoken options — ensure period at end
  if (tag === "CO-T9-Q4" || tag === "CO-T23-Q4") {
    for (let i = 0; i < cleaned.length; i++) {
      if (!/[.?!…]$/.test(cleaned[i])) {
        cleaned[i] += ".";
      }
    }
  }

  return cleaned;
}

function isStructuralLine(line: string): boolean {
  return (
    OPTION_LINE_RE.test(line) ||
    QUESTION_HEADER_RE.test(line) ||
    DIALOGUE_DASH_RE.test(line) ||
    SPEAKER_LINE_RE.test(line)
  );
}

/**
 * Unwrap PDF mid-sentence hard line breaks while preserving real paragraphs,
 * dialogue turns, Question N headers, and A/B/C/D option lines.
 */
function unwrapHardLineBreaks(lines: string[], isEnglish: boolean): string[] {
  const lowerRe = isEnglish ? LOWER_EN : LOWER_FR;
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i].trim();
    if (!cur) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      continue;
    }

    if (out.length > 0) {
      const prev = out[out.length - 1];
      const canJoin =
        prev !== "" &&
        !END_PUNCT.test(prev) &&
        !/:$/.test(prev) &&
        !OPTION_LINE_RE.test(prev) &&
        !QUESTION_HEADER_RE.test(prev) &&
        !isStructuralLine(cur) &&
        (lowerRe.test(cur) || /^[0-9(«"]/.test(cur)) &&
        // Avoid joining two distinct short sentences that happen to lack a period
        // (e.g. CO-T9-Q4: "enchanté... Asie-Europe\nd'où venez-vous ?")
        !(cur.endsWith("?") && prev.length < 80 && /^(?:d'où|où|comment|pourquoi|quand|qui|que|quel|quelle|quels|quelles|est-ce|where|what|when|who|why|how)(?=\s|$)/i.test(cur));

      if (canJoin) {
        // Handle hyphenated word split at line end (e.g. `vous-\nmême` -> `vous-même`)
        if (prev.endsWith("-") && !prev.endsWith(" -")) {
          out[out.length - 1] = prev + cur;
        } else {
          out[out.length - 1] = prev + " " + cur;
        }
        continue;
      }
    }

    out.push(cur);
  }

  return out;
}

// Transcripts whose very first word was truncated in the source audio/OCR —
// don't fabricate missing words; leave their first-line capitalization as-is.
const TRUNCATED_TRANSCRIPT_STARTS = new Set([
  "CO-T23-Q29",
  "CO-T31-Q35",
  "CO-T34-Q32",
  "CO-T40-Q24",
  "CO-T41-Q21",
]);

function cleanTranscriptFr(r: Row): string | null {
  if (!r.transcript) return null;
  const tag = lbl(r);
  const normalized = normalizeCommonPunctuationFr(r.transcript, true);
  const lines = unwrapHardLineBreaks(normalized.split("\n"), false);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line) continue;

    // A. / B. / C. / D. option lines inside transcript
    const optMatch = line.match(OPTION_LINE_RE);
    if (optMatch) {
      let body = capFirst(optMatch[2].trim());
      if (body && !END_PUNCT.test(body)) body += ".";
      lines[idx] = `${optMatch[1]} ${body}`;
      continue;
    }

    // Speaker label lines (e.g. `docteur : Bonjour...`)
    const spkMatch = line.match(SPEAKER_LINE_RE);
    if (spkMatch && spkMatch[1].length <= 20 && !/[?!.,]/.test(spkMatch[1])) {
      const speaker = capFirst(spkMatch[1].trim());
      const rest = spkMatch[2].trim();
      const restCap = rest && LOWER_FR.test(rest) ? capFirst(rest) : rest;
      lines[idx] = restCap ? `${speaker} : ${restCap}` : `${speaker} :`;
      continue;
    }

    // Capitalize first line or lines starting after a sentence-ending previous line
    const prev = idx > 0 ? lines[idx - 1] : "";
    const isSentenceStart =
      idx === 0 || prev === "" || END_PUNCT.test(prev) || QUESTION_HEADER_RE.test(prev);

    let out = line;
    if (
      isSentenceStart &&
      LOWER_FR.test(out) &&
      !(idx === 0 && TRUNCATED_TRANSCRIPT_STARTS.has(tag))
    ) {
      out = capFirst(out);
    }

    // Special case: CO-T9-Q4 / CO-T23-Q4 line 1 ("Enchanté mademoiselle... Asie-Europe")
    if ((tag === "CO-T9-Q4" || tag === "CO-T23-Q4") && idx === 0 && !END_PUNCT.test(out)) {
      out += ".";
    }

    lines[idx] = out;
  }

  // Ensure the final non-empty line (if not a Question header) ends with punctuation
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i]) continue;
    if (!END_PUNCT.test(lines[i]) && !QUESTION_HEADER_RE.test(lines[i])) {
      lines[i] += ".";
    }
    break;
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function cleanTranscriptEn(r: Row): string | null {
  if (!r.transcriptEn) return null;
  const tag = lbl(r);
  const s = r.transcriptEn
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\u02BC/g, "'")
    // English has NO space before ? or !
    .replace(/([^\s])\s+([?!]+)/g, "$1$2")
    .split("\n")
    .map((line) => line.replace(/ {2,}/g, " ").trimEnd())
    .join("\n")
    .trim();

  const lines = unwrapHardLineBreaks(s.split("\n"), true);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line) continue;

    const optMatch = line.match(OPTION_LINE_RE);
    if (optMatch) {
      let body = capFirstEn(optMatch[2].trim());
      if (body && !END_PUNCT.test(body)) body += ".";
      lines[idx] = `${optMatch[1]} ${body}`;
      continue;
    }

    const prev = idx > 0 ? lines[idx - 1] : "";
    const isSentenceStart =
      idx === 0 || prev === "" || END_PUNCT.test(prev) || QUESTION_HEADER_RE.test(prev);

    let out = line;
    if (
      isSentenceStart &&
      LOWER_EN.test(out) &&
      !(idx === 0 && TRUNCATED_TRANSCRIPT_STARTS.has(tag))
    ) {
      out = capFirstEn(out);
    }

    if ((tag === "CO-T9-Q4" || tag === "CO-T23-Q4") && idx === 0 && !END_PUNCT.test(out)) {
      out += ".";
    }

    lines[idx] = out;
  }

  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i]) continue;
    if (!END_PUNCT.test(lines[i]) && !QUESTION_HEADER_RE.test(lines[i])) {
      lines[i] += ".";
    }
    break;
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function cleanPassage(r: Row): string | null {
  if (!r.passage) return null;
  let s = r.passage
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B\uFEFF]/g, "")
    .replace(/\u02BC/g, "'");

  s = closeUpTimes(s);

  // Fix stray newline right after apostrophe (e.g. `d’\némancipation` -> `d’émancipation`)
  s = s.replace(/([dDlLnNsSmMtTcC]['’])\n(?=[A-Za-zÀ-ÿ])/g, "$1");

  // Fix stray horizontal space before single period (keep `.....` dotted fill-in lines and bullet `.` at line start)
  s = s.replace(/([^\s.])[ \t]+\.(?!\.)([A-ZÀ-Ÿ])/g, "$1. $2");
  s = s.replace(/([^\s.])[ \t]+\.(?!\.)([ \t]|$)/gm, "$1.$2");

  // Confirmed drop-cap & OCR fixes in reading passages
  // (CE-T13-Q13 has interleaved 2-column OCR and is intentionally left for manual source check)
  s = s.replace(
    /^urant les investigations journalistiques, le recours\nD à la caméra cachée/,
    "Durant les investigations journalistiques, le recours\nà la caméra cachée",
  );
  s = s.replace(
    /^urant les investigations journalistiques, le recours à la\nD\) caméra cachée/,
    "Durant les investigations journalistiques, le recours à la\ncaméra cachée",
  );
  s = s.replace(/^es néo-nomades ont souvent moins de 30 ans/, "Les néo-nomades ont souvent moins de 30 ans");
  s = s.replace(/^initiée dans les années 1960, la bataille/, "Initiée dans les années 1960, la bataille");
  s = s.replace(
    /^e syndrome d'épuisement professionnel est-il uniquement lié au monde du\nle travail \?/,
    "Le syndrome d'épuisement professionnel est-il uniquement lié au monde du\ntravail ?",
  );
  s = s.replace(/Nous avons bien['’] enregistré votre dossier/, "Nous avons bien enregistré votre dossier");

  return s;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const sql = postgres(process.env.DATABASE_URL!, { max: 2 });

  const rows = await sql<Row[]>`
    SELECT q.id, s.skill, s.free, s.test_number AS "testNumber", q.order_index AS "orderIndex",
           q.question_text AS "questionText", q.options,
           q.transcript, q.transcript_en AS "transcriptEn", q.passage
    FROM tcf_questions q
    JOIN tcf_sets s ON s.id = q.set_id
    ORDER BY s.skill, s.free DESC, s.test_number, q.order_index
  `;

  type Change = {
    row: Row;
    next: {
      questionText: string;
      options: string[];
      transcript: string | null;
      transcriptEn: string | null;
      passage: string | null;
    };
    changedFields: string[];
  };

  const changes: Change[] = [];
  const fieldCounts: Record<string, number> = {};

  for (const row of rows) {
    const next = {
      questionText: cleanQuestionText(row),
      options: cleanOptions(row),
      transcript: cleanTranscriptFr(row),
      transcriptEn: cleanTranscriptEn(row),
      passage: cleanPassage(row),
    };

    const changedFields: string[] = [];
    if (next.questionText !== row.questionText) changedFields.push("questionText");
    if (JSON.stringify(next.options) !== JSON.stringify(row.options)) changedFields.push("options");
    if (next.transcript !== row.transcript) changedFields.push("transcript");
    if (next.transcriptEn !== row.transcriptEn) changedFields.push("transcriptEn");
    if (next.passage !== row.passage) changedFields.push("passage");

    if (changedFields.length > 0) {
      changes.push({ row, next, changedFields });
      for (const f of changedFields) {
        const key = `${row.skill}.${f}`;
        fieldCounts[key] = (fieldCounts[key] ?? 0) + 1;
      }
    }
  }

  console.log(`Scanned ${rows.length} questions; ${changes.length} rows will be updated.`);
  console.log("Changes by skill.field:", fieldCounts);

  // Print sample diffs per category
  const showSample = (pred: (c: Change) => boolean, title: string, limit = 5) => {
    const matched = changes.filter(pred);
    console.log(`\n--- ${title} (${matched.length} rows, showing up to ${limit}) ---`);
    for (const c of matched.slice(0, limit)) {
      console.log(`  ${lbl(c.row)} [${c.changedFields.join(", ")}]`);
      if (c.changedFields.includes("questionText")) {
        console.log(`    QT  - ${JSON.stringify(c.row.questionText)}`);
        console.log(`    QT  + ${JSON.stringify(c.next.questionText)}`);
      }
      if (c.changedFields.includes("options")) {
        console.log(`    OPT - ${JSON.stringify(c.row.options)}`);
        console.log(`    OPT + ${JSON.stringify(c.next.options)}`);
      }
      if (c.changedFields.includes("transcript")) {
        console.log(`    TR  - ${JSON.stringify(c.row.transcript?.slice(0, 180))}`);
        console.log(`    TR  + ${JSON.stringify(c.next.transcript?.slice(0, 180))}`);
      }
      if (c.changedFields.includes("transcriptEn")) {
        console.log(`    EN  - ${JSON.stringify(c.row.transcriptEn?.slice(0, 180))}`);
        console.log(`    EN  + ${JSON.stringify(c.next.transcriptEn?.slice(0, 180))}`);
      }
      if (c.changedFields.includes("passage")) {
        console.log(`    PAS - ${JSON.stringify(c.row.passage?.slice(0, 160))}`);
        console.log(`    PAS + ${JSON.stringify(c.next.passage?.slice(0, 160))}`);
      }
    }
  };

  showSample((c) => lbl(c.row) === "CO-T9-Q4", "Screenshot target CO-T9-Q4", 1);
  showSample((c) => c.row.skill === "listening" && c.changedFields.includes("options"), "Listening options", 8);
  showSample((c) => c.row.skill === "listening" && c.changedFields.includes("transcript"), "Listening transcript", 6);
  showSample((c) => c.row.skill === "reading" && c.changedFields.includes("options"), "Reading options", 6);
  showSample((c) => c.row.skill === "reading" && c.changedFields.includes("passage"), "Reading passage", 10);

  if (!apply) {
    console.log("\nDry run complete; database was NOT modified. Pass --apply to write changes.");
    await sql.end();
    return;
  }

  // Backup all affected rows before writing
  const backupPath = path.resolve(process.cwd(), `data/tcf-before-text-clean-${new Date().toISOString().slice(0, 10)}.json`);
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      changes.map((c) => ({
        id: c.row.id,
        label: lbl(c.row),
        questionText: c.row.questionText,
        options: c.row.options,
        transcript: c.row.transcript,
        transcriptEn: c.row.transcriptEn,
        passage: c.row.passage,
      })),
      null,
      2,
    ),
  );
  console.log(`\nBacked up ${changes.length} rows to ${backupPath}`);

  let written = 0;
  await sql.begin(async (tx) => {
    const q = tx as unknown as typeof sql;
    for (const c of changes) {
      await q`
        UPDATE tcf_questions
        SET question_text = ${c.next.questionText},
            options = ${sql.json(c.next.options)},
            transcript = ${c.next.transcript},
            transcript_en = ${c.next.transcriptEn},
            passage = ${c.next.passage}
        WHERE id = ${c.row.id}
      `;
      written++;
    }
  });

  console.log(`Updated ${written} rows in tcf_questions.`);
  await sql.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
