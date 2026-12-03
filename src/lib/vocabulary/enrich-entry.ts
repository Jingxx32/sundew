import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { userVocabulary } from "@/lib/db/schema";
import { enrichVocab } from "@/lib/ai/enrich";

/** Fills the full dictionary entry for a word the user keeps. Callers check access and budget. */
export async function enrichEntryForUser(userId: string, lemma: string): Promise<void> {
  const row = (
    await db
      .select()
      .from(userVocabulary)
      .where(and(eq(userVocabulary.userId, userId), eq(userVocabulary.lemma, lemma)))
      .limit(1)
  )[0];
  if (!row) return;
  const rich = await enrichVocab(lemma, row.pos);
  await db
    .update(userVocabulary)
    .set({ richEntry: rich, enrichedAt: new Date() })
    .where(and(eq(userVocabulary.userId, userId), eq(userVocabulary.lemma, lemma)));
}
