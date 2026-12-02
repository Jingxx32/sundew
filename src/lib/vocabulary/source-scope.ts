import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { documents, tcfQuestions, tcfSets } from "@/lib/db/schema";
import { sampleSetCondition } from "@/lib/access/tcf-guard";
import type { TcfAccess } from "@/lib/access/tcf-scope";
import type { LookupSource } from "@/lib/vocabulary/types";

/** The caller owns the reading document, or the TCF question is inside their scope. */
export async function assertLookupSource(userId: string, source: LookupSource, tcfScope: TcfAccess): Promise<void> {
  if (source.type === "reading") {
    const document = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, source.documentId), eq(documents.userId, userId)))
      .limit(1);
    if (document.length === 0) throw new Error("Document not found");
    return;
  }

  // Outside the caller's TCF scope a question reads exactly like an unknown one.
  if (tcfScope === "none") throw new Error("TCF question not found");
  const question = await db
    .select({ id: tcfQuestions.id })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfQuestions.setId, tcfSets.id))
    .where(and(eq(tcfQuestions.id, source.tcfQuestionId), sampleSetCondition(tcfScope === "sample")))
    .limit(1);
  if (question.length === 0) throw new Error("TCF question not found");
}
