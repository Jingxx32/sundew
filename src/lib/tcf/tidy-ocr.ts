/**
 * Tidy the raw text Tesseract returns for a reading question.
 *
 * Tesseract reads one printed bullet or arrow as "+", "+.", "*-", ">", "@", "." or "e" from one
 * line to the next, so a list came out with a dash on some items only. It also keeps the blank lines
 * that separate a title, a list and the text around it, which is the only layout it reports.
 */

const MISREAD_BULLET = /^(?:[+*>@•·▪►▷-][.-]?|[.–—e]) +(?=\S)/;

/** "12 :14" is a time, not a colon that takes a French space. */
export function closeUpTimes(text: string): string {
  return text.replace(/\b(\d{1,2}) :(\d{2})\b/g, "$1:$2");
}

/** The sentence goes on after the gap, so the gap is not a paragraph break. */
function runsOn(line: string, next: string): boolean {
  return /[^.!?…:;»]$/.test(line) && /^[a-zà-ÿœ]/.test(next);
}

export function tidyOcr(raw: string): string[] {
  const lines = raw.split("\n").map((line) => closeUpTimes(line.replace(/[ \t]{2,}/g, " ").trim()));

  // One marked line can be a real "+ petit déjeuner"; two or more in the document are a list.
  const isList = lines.filter((line) => MISREAD_BULLET.test(line)).length > 1;

  const tidied: string[] = [];
  let gap = false;
  for (const raw of lines) {
    if (raw === "") {
      gap = tidied.length > 0;
      continue;
    }
    const line = isList ? raw.replace(MISREAD_BULLET, "- ") : raw;
    if (gap && !runsOn(tidied[tidied.length - 1], line)) tidied.push("");
    tidied.push(line);
    gap = false;
  }
  return tidied;
}
