/** Table look-up for a surface form. Pure and data-free, so client components can import it. */
import type { ConjugationTable } from "./conjugation";

/** Where a surface form sits in the table (several places for syncretic forms). */
export function findForm(table: ConjugationTable, surface: string): { mood: string; tense: string; person: number }[] {
  const s = surface.trim().toLowerCase();
  return table.moods.flatMap(({ mood, tenses }) =>
    tenses.flatMap((t) => t.cells.filter((c) => c.form.toLowerCase() === s).map((c) => ({ mood, tense: t.key, person: c.person }))),
  );
}
