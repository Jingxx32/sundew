/**
 * Deletes one user's data. Not "use server": called from Better Auth hooks,
 * the guest cleanup route and scripts.
 */
import { eq, like, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { inviteCodes, rateLimits, speakingAssets, users } from "@/lib/db/schema";
import { OWNED_DELETE_ORDER } from "./owned-tables";

export type Dbx = typeof db | Parameters<Parameters<(typeof db)["transaction"]>[0]>[0];

export const USER_HAS_INVITE_CODES_MESSAGE = "Reassign or delete this user's invite codes first.";

/** invite_codes.created_by has no ON DELETE, so a user who created codes cannot be deleted. */
export async function ownsInviteCodes(userId: string, dbx: Dbx = db): Promise<boolean> {
  const [row] = await dbx.select({ one: sql<number>`1` }).from(inviteCodes).where(eq(inviteCodes.createdBy, userId)).limit(1);
  return Boolean(row);
}

/** Best-effort removal of R2 / local speaking audio blobs after DB rows are deleted. */
async function removeRecordingBlobs(objectKeys: string[]): Promise<void> {
  if (objectKeys.length === 0 || !process.env.NEXT_RUNTIME) return;
  try {
    const { deleteRecording } = await import("@/lib/storage/speaking-recordings");
    const results = await Promise.allSettled(objectKeys.map((key) => deleteRecording(key)));
    for (const r of results) {
      if (r.status === "rejected") {
        console.warn("[account-delete] failed to delete speaking recording:", r.reason);
      }
    }
  } catch (err) {
    console.warn("[account-delete] could not load recording storage for cleanup:", err);
  }
}

async function listOwnedRecordingKeys(userId: string, dbx: Dbx): Promise<string[]> {
  const rows = await dbx
    .select({ objectKey: speakingAssets.objectKey })
    .from(speakingAssets)
    .where(eq(speakingAssets.userId, userId));
  return rows.map((r) => r.objectKey).filter(Boolean);
}

/** Deletes every row the user owns, children first. Leaves the users row. */
export async function purgeOwnedData(userId: string, dbx: Dbx = db): Promise<Record<string, number>> {
  const recordingKeys = dbx === db ? await listOwnedRecordingKeys(userId, dbx) : [];
  const counts: Record<string, number> = {};
  for (const { name, table, scope } of OWNED_DELETE_ORDER) {
    const deleted = await dbx.delete(table).where(scope(userId)).returning({ one: sql<number>`1` });
    if (deleted.length) counts[name] = deleted.length;
  }
  await dbx.delete(rateLimits).where(like(rateLimits.key, `app:ai:guest:user:${userId}:%`));
  if (dbx === db && recordingKeys.length > 0) {
    await removeRecordingBlobs(recordingKeys);
  }
  return counts;
}

/** Purges owned data, then the users row (sessions and accounts cascade) — in one transaction. */
export async function deleteUserData(userId: string, dbx: Dbx = db): Promise<Record<string, number>> {
  let recordingKeys: string[] = [];
  const run = async (tx: Dbx) => {
    // Fail before deleting anything: the users row would be blocked by the invite_codes foreign key.
    if (await ownsInviteCodes(userId, tx)) throw new Error(USER_HAS_INVITE_CODES_MESSAGE);
    if (dbx === db) {
      recordingKeys = await listOwnedRecordingKeys(userId, tx);
    }
    const counts = await purgeOwnedData(userId, tx);
    await tx.delete(users).where(eq(users.id, userId));
    return counts;
  };
  const counts = dbx === db ? await db.transaction(run) : await run(dbx);
  if (dbx === db && recordingKeys.length > 0) {
    await removeRecordingBlobs(recordingKeys);
  }
  return counts;
}
