/**
 * Rebuild paragraphs from an OCR'd TCF reading passage.
 *
 * `scripts/ocr-tcf-reading.ts` stores one DB line per line of the source image,
 * and drops blank lines, so a stored passage is a stack of hard wraps with no
 * paragraph structure left. Rendering it verbatim turns a five-line note into a
 * ragged column. This joins the wrapped lines back up while keeping the lines
 * that are structure — salutations, closings, signatures, headings, lists.
 *
 * Rendering-time only: the DB keeps the raw OCR text, so the heuristics below
 * can be changed without a migration.
 */

/** Sentence-final punctuation. A line ending here is a real line. */
const TERMINAL = /[.!?;»…]["»']?$/;

/**
 * A colon ends a heading ("Heures d'ouverture du service consulaire :") but
 * also sits mid-sentence in French ("… pas un rapport affectif : on ne demande
 * pas …"). Length separates the two.
 */
const COLON_HEADING_MAX_LENGTH = 45;

/** A one- or two-word capitalised last line is a signature, not a wrap. */
const SIGNATURE_MAX_LENGTH = 30;
const SIGNATURE_MAX_WORDS = 2;

function isSignature(line: string): boolean {
  return (
    line.length <= SIGNATURE_MAX_LENGTH &&
    line.split(/\s+/).length <= SIGNATURE_MAX_WORDS &&
    /^[A-ZÀÂÇÉÈÊËÎÏÔÛÙÜŸÑ]/.test(line)
  );
}

/** A salutation ("Cher Paul,") reads as its own line; a wrapped clause does not. */
const SALUTATION_MAX_LENGTH = 30;

/** Sign-offs that stand alone even without punctuation ("Bises", "Cordialement"). */
const CLOSING =
  /^(bises|bisous|(très )?cordialement|amicalement|sincèrement|salutations( distinguées)?|bien à vous|à bientôt|à très bientôt|je t'embrasse|merci( d'avance)?|au revoir|salut)[\s,.!]*$/i;

/**
 * Openers of a TCF prompt. The OCR sometimes leaves a prompt's first line at the
 * end of the passage; this keeps it on its own line instead of gluing it to the
 * signature. Removing it is a separate, non-layout decision.
 */
const PROMPT_OPENER =
  /^(\(\d+\)\s*)?(qu'est-ce|que\s|qu'|quel|quelle|quels|quelles|qui\s|quand\s|où\s|pourquoi|comment|combien|selon\s|d'après|à qui|de quoi|dans quel)/i;

/**
 * A short opening line followed by a fresh capitalised one is a heading
 * ("Covoiturage", "Objet : réunion de service"), not a wrap. Restricted to the
 * first line: elsewhere a capital usually starts a proper noun that belongs to
 * the clause above it ("… au foyer" / "Valmoutiers."). A line that already holds
 * a full sentence, or stops on a word that needs a complement, is running text
 * ("Il est midi. Je mange chez" / "Luc.").
 */
const HEADING_MAX_LENGTH = 35;
const SENTENCE_INSIDE = /[.!?…]\s+\S/;
const NEEDS_COMPLEMENT =
  /(?:^|[\s'’])(?:le|la|les|l['’]|un|une|des|du|de|d['’]|au|aux|à|et|ou|en|dans|pour|par|sur|sous|avec|sans|chez|vers|entre|que|qui|dont|où|mon|ma|mes|ton|ta|tes|son|sa|ses|notre|nos|votre|vos|leur|leurs|ce|cet|cette|ces|est|sont)$/i;

function isHeading(line: string): boolean {
  return line.length <= HEADING_MAX_LENGTH && !SENTENCE_INSIDE.test(line) && !NEEDS_COMPLEMENT.test(line);
}

/** This line break falls inside a sentence, so the source wrapped here. */
function isWrap(line: string, next: string): boolean {
  if (TERMINAL.test(line)) return false;
  return /^(?:[a-zà-ÿœ]|\d+\.?$)/.test(next) || NEEDS_COMPLEMENT.test(line) || (line.endsWith(",") && line.length > SALUTATION_MAX_LENGTH);
}

/**
 * In wrapped text a sentence can end exactly where the line is full; that is a wrap
 * too. The break is deliberate only if the next word would still have fitted.
 */
function nextWordFits(line: string, next: string, width: number): boolean {
  return line.length + 1 + next.split(/\s+/)[0].length <= width;
}

function isBreakAfter(line: string, next: string, index: number, nextIsLast: boolean, width: number): boolean {
  if (line.endsWith(":") && line.length <= COLON_HEADING_MAX_LENGTH) return true;
  if (line.endsWith(",") && line.length <= SALUTATION_MAX_LENGTH) return true;
  if (CLOSING.test(line)) return true;
  if (CLOSING.test(next)) return true;
  if (nextIsLast && PROMPT_OPENER.test(next)) return true;
  if (nextIsLast && isSignature(next)) return true;
  if (TERMINAL.test(line)) return nextWordFits(line, next, width);
  if (index === 0 && isHeading(line) && /^[A-ZÀÂÇÉÈÊËÎÏÔÛÙÜŸÑ«"]/.test(next)) return true;
  return false;
}

type Row = { text: string; wrapped: boolean };

/** Rebuilds the rows of one block (a run of lines without a blank line between them). */
function rebuildRows(lines: string[], isFirst: boolean, isLast: boolean): Row[] {
  // Nothing in the block wraps: it is a list, a timetable, a mail header. Keep every line.
  if (!lines.some((line, i) => i + 1 < lines.length && isWrap(line, lines[i + 1]))) {
    return lines.map((text) => ({ text, wrapped: false }));
  }

  const width = Math.max(...lines.map((line) => line.length));
  const rows: Row[] = [];
  let current: string[] = [];
  lines.forEach((line, index) => {
    current.push(line);
    const next = lines[index + 1];
    const nextIsLast = isLast && index + 2 === lines.length;
    if (next === undefined || isBreakAfter(line, next, isFirst ? index : index + 1, nextIsLast, width)) {
      rows.push({ text: current.join(" "), wrapped: current.length > 1 });
      current = [];
    }
  });
  return rows;
}

/**
 * One string per rebuilt paragraph, ready to render as its own <p>. Short lines that
 * belong together (a sign-off and its signature, opening hours) share a paragraph,
 * separated by "\n"; render with `whitespace-pre-line`.
 */
export function reflowPassage(passage: string): string[] {
  const blocks: string[][] = [[]];
  for (const line of passage.split("\n").map((raw) => raw.trim())) {
    if (line !== "") blocks[blocks.length - 1].push(line);
    else if (blocks[blocks.length - 1].length > 0) blocks.push([]);
  }
  if (blocks[blocks.length - 1].length === 0) blocks.pop();

  return blocks.flatMap((lines, index) => {
    const paragraphs: string[] = [];
    let previousWrapped = true;
    for (const row of rebuildRows(lines, index === 0, index === blocks.length - 1)) {
      if (row.wrapped || previousWrapped) paragraphs.push(row.text);
      else paragraphs[paragraphs.length - 1] += `\n${row.text}`;
      previousWrapped = row.wrapped;
    }
    return paragraphs;
  });
}
