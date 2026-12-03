/**
 * One-time move of saved words into the notebook (notebook-cards spec §6.4): every
 * user_vocabulary row with saved_at and no vocabulary card for its lemma gets one, built from
 * the stored look-up. A word whose only card was dismissed is skipped: the dismissal stands.
 * No AI call. One transaction; --dry rolls it back after printing the counts.
 *
 *   npm run notebook:migrate-saved-words -- --dry   # counts only, nothing written
 *   npm run notebook:migrate-saved-words            # write
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq, isNotNull } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { tcfNotes, userVocabulary, vocabularyGaps } from "../src/lib/db/schema";
import { dictionaryCard } from "../src/lib/tcf/notebook/dictionary-card";

const dry = process.argv.includes("--dry");
class DryRun extends Error {}

const key = (s: string) => s.normalize("NFC").trim().toLowerCase();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url);
  const db = drizzle(sql, { schema });
  const counts = { processed: 0, created: 0, skippedDismissed: 0, skippedCarded: 0 };

  try {
    await db.transaction(async (tx) => {
      const saved = await tx
        .select({
          userId: userVocabulary.userId,
          lemma: userVocabulary.lemma,
          translation: userVocabulary.translation,
          inContext: userVocabulary.inContext,
          sentenceContext: userVocabulary.sentenceContext,
        })
        .from(userVocabulary)
        .where(isNotNull(userVocabulary.savedAt));
      const cards = await tx
        .select({ userId: tcfNotes.userId, lemma: tcfNotes.lemma, status: tcfNotes.status })
        .from(tcfNotes)
        .where(and(eq(tcfNotes.kind, "vocabulary"), isNotNull(tcfNotes.lemma)));
      // Per (user, lemma): "carded" if any card is not dismissed, else "dismissed".
      const state = new Map<string, "carded" | "dismissed">();
      for (const c of cards) {
        const k = `${c.userId}|${key(c.lemma!)}`;
        if (c.status !== "dismissed") state.set(k, "carded");
        else if (!state.has(k)) state.set(k, "dismissed");
      }

      for (const w of saved) {
        counts.processed += 1;
        const existing = state.get(`${w.userId}|${key(w.lemma)}`);
        if (existing === "carded") {
          counts.skippedCarded += 1;
          continue;
        }
        if (existing === "dismissed") {
          counts.skippedDismissed += 1;
          continue;
        }
        const [gap] = await tx
          .select({ id: vocabularyGaps.id })
          .from(vocabularyGaps)
          .where(and(eq(vocabularyGaps.userId, w.userId), eq(vocabularyGaps.lemma, w.lemma), eq(vocabularyGaps.gapType, "recognition")))
          .limit(1);
        const card = dictionaryCard({ lemma: w.lemma, gloss: w.translation ?? w.lemma, inContext: w.inContext, sentence: w.sentenceContext });
        await tx.insert(tcfNotes).values({
          userId: w.userId,
          kind: "vocabulary",
          lemma: w.lemma,
          vocabularyGapId: gap?.id ?? null,
          topic: card.topic,
          point: card.point,
          front: card.front,
          back: card.back,
        });
        counts.created += 1;
      }
      console.log(
        `processed ${counts.processed} / created ${counts.created} / skipped dismissed ${counts.skippedDismissed} / skipped already carded ${counts.skippedCarded}`,
      );
      if (dry) throw new DryRun();
    });
    console.log("Committed.");
  } catch (err) {
    if (!(err instanceof DryRun)) throw err;
    console.log("Dry run: rolled back, nothing written.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
