/**
 * Gives each new guest copies of the sample author's speaking scripts, so the pronunciation
 * lab has something to read aloud without generating a script (an AI call). Copied from the
 * database at guest creation like the sample notebook cards; fixtures hold no speaking tables.
 * Not "use server".
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Dbx } from "@/lib/account/delete";
import { speakingScripts, users } from "@/lib/db/schema";
import { SAMPLE_AUTHOR_EMAIL } from "./notebook";

export type AuthorScript = { promptId: string; content: string; createdAt: Date };
export type NewSpeakingScript = typeof speakingScripts.$inferInsert;

/** Pure: the newest non-empty script per prompt becomes a fresh script for `userId`. */
export function planSampleScripts(
  authorScripts: AuthorScript[],
  userId: string,
  now: Date,
  newId: () => string,
): NewSpeakingScript[] {
  const newest = new Map<string, AuthorScript>();
  for (const script of authorScripts) {
    if (!script.content.trim()) continue;
    const kept = newest.get(script.promptId);
    if (!kept || script.createdAt > kept.createdAt) newest.set(script.promptId, script);
  }
  return [...newest.values()].map((script) => ({
    id: newId(),
    userId,
    promptId: script.promptId,
    content: script.content,
    profileSnapshot: null,
    createdAt: now,
  }));
}

/** Returns rows inserted. Never throws for a missing author or no scripts. */
export async function seedSampleSpeakingScripts(userId: string, now: Date, tx: Dbx): Promise<number> {
  const [author] = await tx.select({ id: users.id }).from(users).where(eq(users.email, SAMPLE_AUTHOR_EMAIL)).limit(1);
  if (!author) {
    console.warn(`Sample speaking: no ${SAMPLE_AUTHOR_EMAIL} account; guests start with no scripts.`);
    return 0;
  }
  const authorScripts = await tx
    .select({ promptId: speakingScripts.promptId, content: speakingScripts.content, createdAt: speakingScripts.createdAt })
    .from(speakingScripts)
    .where(eq(speakingScripts.userId, author.id));
  const rows = planSampleScripts(authorScripts, userId, now, randomUUID);
  if (!rows.length) {
    console.warn("Sample speaking: the sample author has no scripts.");
    return 0;
  }
  await tx.insert(speakingScripts).values(rows);
  return rows.length;
}
