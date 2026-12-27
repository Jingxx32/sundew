"use server";

import { and, asc, desc, eq, inArray, isNull, like, lte, notLike, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  tcfNoteReviews,
  tcfNotes,
  tcfQuestions,
  tcfSets,
  tcfTutorMessages,
  vocabularyGaps,
  type TcfGeneratedReviewItem,
  type TcfNoteKind,
} from "@/lib/db/schema";
import { AuthenticationError } from "@/lib/auth/session";
import { requireFeature } from "@/lib/access/guard";
import { assertTcfQuestionsInScope, requireTcfPractice } from "@/lib/access/tcf-guard";
import { assertAiBudget } from "@/lib/access/ai-guard";
import { generateReviewItems, proposeCard } from "@/lib/ai/tutor";
import { leitnerAfter, leitnerAfterHint } from "@/lib/vocabulary/leitner";
import { gradeFill } from "@/lib/vocabulary/word-cloze";
import { resolveLookupForUser } from "@/lib/vocabulary/resolve-lookup";
import { upsertGap } from "@/lib/vocabulary/gaps";
import { explanationLocatorLabel } from "@/lib/tcf/parse-explanation";
import { summarizeQuestion } from "@/lib/tcf/tutor/card-context";
import { isTopicForKind } from "@/lib/tcf/notebook/topics";
import { THREAD_RESEND_LIMIT } from "@/lib/tcf/tutor/context";
import { expressionLemma, findVocabularyDuplicate } from "@/lib/tcf/notebook/rules";
import { reviveNoteForUser } from "@/lib/tcf/notebook/revive";
import { entryIdsForLemmas, lemmaKey } from "@/lib/dictionary/entry-ids";
import { entriesByIds } from "@/lib/dictionary/lookup";
import { wordRecordView } from "@/lib/tcf/notebook/record-view";
import {
  countActiveNotesBySkill,
  countDueNotesBySkill,
  findVocabularyNoteByLemma,
  IN_NOTEBOOK_REVIEW,
  listNoteLines,
  listNotebook,
  type NotebookListItem,
  type NotebookSource,
} from "@/lib/tcf/notebook/queries";
import type { NotebookSkill } from "@/lib/tcf/notebook/skill";
import {
  CardDraftSchema,
  FOCUS_MAX,
  NOTE_KINDS,
  normalizeProposal,
  validateReviewItem,
  type CardDraft,
  type CardProposalResult,
} from "@/lib/tcf/tutor/schemas";

export type TutorThreadMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  notes: Array<{ point: string }>;
};

const NOTEBOOK_REVIEW_LIMIT = 15;

/**
 * Every page that shows notebook cards or their due counts. Not called by actions used on TCF
 * pages (Add to notebook, Review again): a revalidating action makes the router re-fetch the
 * current page, and a page older than the deployment then reloads in full. Those pages are
 * dynamic, so they show the new card on the next visit anyway.
 */
function revalidateNotebookViews(): void {
  for (const path of ["/today", "/review", "/listening", "/reading", "/notebook", "/vocabulary"])
    revalidatePath(path);
}

export type NotebookReviewCard = {
  noteId: string;
  kind: TcfNoteKind;
  point: string;
  /** The record's note; the point alone when a legacy row has none. */
  body: string;
  box: number;
  sourceQuestionId: string | null;
  sourceLocator: string | null;
};

/** The user's own assistant message; anything else is "not found". */
async function loadOwnedAssistantMessage(userId: string, messageId: string) {
  const [message] = await db
    .select()
    .from(tcfTutorMessages)
    .where(
      and(
        eq(tcfTutorMessages.id, messageId),
        eq(tcfTutorMessages.userId, userId),
        eq(tcfTutorMessages.role, "assistant"),
      ),
    )
    .limit(1);
  if (!message) throw new Error("Tutor message not found");
  return message;
}

/** A vocabulary note is scheduled through its gap; its own status still drives duplicate detection. */
async function activateNote(userId: string, noteId: string): Promise<void> {
  await db
    .update(tcfNotes)
    .set({ status: "active" })
    .where(and(eq(tcfNotes.id, noteId), eq(tcfNotes.userId, userId)));
}

export async function getTutorThread(questionId: string): Promise<TutorThreadMessage[]> {
  const user = await requireFeature("tcf");
  const { sampleOnly } = await requireTcfPractice();
  await assertTcfQuestionsInScope(sampleOnly, [questionId]);
  const rows = await db
    .select({
      id: tcfTutorMessages.id,
      role: tcfTutorMessages.role,
      content: tcfTutorMessages.content,
      notePoint: tcfNotes.point,
    })
    .from(tcfTutorMessages)
    .leftJoin(
      tcfNotes,
      and(eq(tcfNotes.sourceMessageId, tcfTutorMessages.id), eq(tcfNotes.userId, user.id)),
    )
    .where(and(eq(tcfTutorMessages.userId, user.id), eq(tcfTutorMessages.questionId, questionId)))
    .orderBy(asc(tcfTutorMessages.createdAt), asc(tcfNotes.createdAt));

  const byId = new Map<string, TutorThreadMessage>();
  for (const r of rows) {
    let msg = byId.get(r.id);
    if (!msg) {
      msg = { id: r.id, role: r.role, content: r.content, notes: [] };
      byId.set(r.id, msg);
    }
    if (r.notePoint !== null) msg.notes.push({ point: r.notePoint });
  }
  return [...byId.values()];
}

/**
 * Drafts one or more cards from the tutor thread up to `messageId`. Before the learner answers
 * (`revealed` false) the card writer gets no answer key. Model failures throw so the
 * learner sees them; `none` means the exchange taught nothing testable.
 */
export async function proposeTutorCard(
  messageId: string,
  revealed: boolean,
  choice?: { kind: TcfNoteKind | null; focus: string | null },
): Promise<CardProposalResult> {
  const user = await requireFeature("tcf");
  const kind = choice?.kind ?? null;
  const focus = typeof choice?.focus === "string" ? choice.focus.normalize("NFC").trim().slice(0, FOCUS_MAX) || null : null;
  if (kind !== null && !(NOTE_KINDS as readonly string[]).includes(kind)) throw new Error("Invalid kind");
  await assertAiBudget("tutor");
  const answer = await loadOwnedAssistantMessage(user.id, messageId);

  const thread = await db
    .select({ role: tcfTutorMessages.role, content: tcfTutorMessages.content })
    .from(tcfTutorMessages)
    .where(
      and(
        eq(tcfTutorMessages.userId, user.id),
        eq(tcfTutorMessages.questionId, answer.questionId),
        lte(tcfTutorMessages.createdAt, answer.createdAt),
      ),
    )
    .orderBy(desc(tcfTutorMessages.createdAt))
    .limit(THREAD_RESEND_LIMIT);
  const [question] = await db
    .select({ questionText: tcfQuestions.questionText, options: tcfQuestions.options, answer: tcfQuestions.answer })
    .from(tcfQuestions)
    .where(eq(tcfQuestions.id, answer.questionId))
    .limit(1);
  if (!question || !thread.some((t) => t.role === "user")) return { type: "none" };

  const lines = await listNoteLines(user.id, 200);
  const hasChoice = Boolean(kind || focus);
  try {
    const normalized = normalizeProposal(
      await proposeCard({
        thread: thread.reverse(),
        questionSummary: summarizeQuestion(question, revealed),
        existing: lines,
        choice: hasChoice ? { kind, focus } : undefined,
      }),
      lines,
    );
    if (hasChoice && normalized.type === "items") {
      return { type: "items", items: normalized.items.slice(0, 1) };
    }
    return normalized;
  } catch (err) {
    console.error("Tutor card proposal failed", err);
    throw err;
  }
}

export async function addTutorCard(messageId: string, draft: CardDraft): Promise<{ noteId: string; point: string }> {
  const card = CardDraftSchema.parse(draft);
  const user = await requireFeature("tcf");
  const normalizedPoint = card.point.normalize("NFC").trim();

  // A repeated click on the same card from the same message returns the card it already made, even with the budget spent.
  const [already] = await db
    .select({ id: tcfNotes.id, point: tcfNotes.point })
    .from(tcfNotes)
    .where(
      and(
        eq(tcfNotes.userId, user.id),
        eq(tcfNotes.sourceMessageId, messageId),
        eq(tcfNotes.kind, card.kind),
        eq(tcfNotes.point, normalizedPoint),
      ),
    )
    .limit(1);
  if (already) return { noteId: already.id, point: already.point };

  const message = await loadOwnedAssistantMessage(user.id, messageId);

  const [question] = await db
    .select({ orderIndex: tcfQuestions.orderIndex, testNumber: tcfSets.testNumber, free: tcfSets.free, skill: tcfSets.skill })
    .from(tcfQuestions)
    .innerJoin(tcfSets, eq(tcfSets.id, tcfQuestions.setId))
    .where(eq(tcfQuestions.id, message.questionId))
    .limit(1);
  if (!question) throw new Error("Tutor message not found");
  const sourceLocator = explanationLocatorLabel({
    skill: question.skill,
    test: question.testNumber,
    free: question.free,
    question: question.orderIndex,
  });

  let lemma: string | null = null;
  let dictionaryEntryId: string | null = null;
  if (card.kind === "vocabulary") {
    const lemmaInput = card.lemma?.trim();
    if (!lemmaInput) throw new Error("A vocabulary card needs a lemma");
    await assertAiBudget("lookup");

    const expression = expressionLemma(lemmaInput);
    const lines = await listNoteLines(user.id, 200);
    const duplicate = findVocabularyDuplicate(lines, expression ?? lemmaInput);
    const duplicateGap = duplicate
      ? (
          await db
            .select({ lemma: vocabularyGaps.lemma, gapType: vocabularyGaps.gapType })
            .from(vocabularyGaps)
            .innerJoin(tcfNotes, eq(tcfNotes.vocabularyGapId, vocabularyGaps.id))
            .where(and(eq(tcfNotes.id, duplicate.id), eq(tcfNotes.userId, user.id), eq(vocabularyGaps.userId, user.id)))
            .limit(1)
        )[0]
      : undefined;
    if (duplicate && duplicateGap) {
      await upsertGap({ userId: user.id, lemma: duplicateGap.lemma, gapType: duplicateGap.gapType, source: "tutor" });
      await activateNote(user.id, duplicate.id);
      return { noteId: duplicate.id, point: duplicate.point };
    }

    // No word-review gap: a tutor word record has a full explanation and is reviewed in the
    // notebook with generated questions (IN_NOTEBOOK_REVIEW), not as a word-to-gloss flashcard.
    const outcome = await resolveLookupForUser(
      user,
      lemmaInput,
      card.sentence ?? card.point,
      { type: "tcf", tcfQuestionId: message.questionId },
      null,
    );
    if (outcome.status === "locked") throw new AuthenticationError("FEATURE_LOCKED");
    // The model's lemma for a word may be an inflected form, so the resolved lemma is canonical;
    // an expression keeps its own text.
    lemma = expression ?? outcome.lemma;
    dictionaryEntryId = (await entryIdsForLemmas([lemma])).get(lemmaKey(lemma)) ?? null;

    // A dismissed card for the word is revived rather than duplicated.
    const existing =
      duplicate ?? findVocabularyDuplicate(lines, lemma) ?? (await findVocabularyNoteByLemma(user.id, lemma));
    if (existing) {
      await activateNote(user.id, existing.id);
      return { noteId: existing.id, point: existing.point };
    }
  }

  const [inserted] = await db
    .insert(tcfNotes)
    .values({
      userId: user.id,
      kind: card.kind,
      lemma,
      byEar: card.kind === "vocabulary" && card.byEar,
      comprehensionTag: card.comprehensionTag,
      topic: card.topic,
      point: normalizedPoint,
      body: card.body,
      sentence: card.kind === "vocabulary" ? card.sentence : null,
      dictionaryEntryId,
      sourceQuestionId: message.questionId,
      sourceLocator,
      sourceMessageId: messageId,
      box: 1,
      dueAt: new Date(),
    })
    .returning({ id: tcfNotes.id, point: tcfNotes.point });

  if (!inserted) throw new Error("Could not save the card");
  return { noteId: inserted.id, point: inserted.point };
}

export async function reviveNote(noteId: string): Promise<void> {
  const { user } = await requireTcfPractice();
  await reviveNoteForUser(user.id, noteId);
}

/** Due cards, optionally for one skill. Cards whose locator names no skill are reviewed under Listening. */
export async function getDueNotebookCards(skill?: NotebookSkill): Promise<NotebookReviewCard[]> {
  const { user } = await requireTcfPractice();
  const rows = await db
    .select({
      noteId: tcfNotes.id,
      kind: tcfNotes.kind,
      point: tcfNotes.point,
      body: tcfNotes.body,
      box: tcfNotes.box,
      sourceQuestionId: tcfNotes.sourceQuestionId,
      sourceLocator: tcfNotes.sourceLocator,
    })
    .from(tcfNotes)
    .where(
      and(
        eq(tcfNotes.userId, user.id),
        eq(tcfNotes.status, "active"),
        IN_NOTEBOOK_REVIEW,
        lte(tcfNotes.dueAt, new Date()),
        // Mirrors reviewSkillForLocator: reading is CE-, listening is everything else.
        skill === "reading"
          ? like(tcfNotes.sourceLocator, "CE-%")
          : skill === "listening"
            ? or(isNull(tcfNotes.sourceLocator), notLike(tcfNotes.sourceLocator, "CE-%"))
            : undefined,
      ),
    )
    .orderBy(asc(tcfNotes.dueAt))
    .limit(NOTEBOOK_REVIEW_LIMIT);
  return rows.map((r) => ({ ...r, body: r.body ?? r.point }));
}

/** One AI call for a whole session. A card whose item is missing or invalid maps to null (self-grading). */
export async function generateNotebookReview(
  noteIds: string[],
): Promise<Record<string, TcfGeneratedReviewItem | null>> {
  if (noteIds.length > NOTEBOOK_REVIEW_LIMIT) throw new Error("Too many cards in one review");
  const user = await requireFeature("tcf");
  await assertAiBudget("tutor");

  const result: Record<string, TcfGeneratedReviewItem | null> = {};
  for (const id of noteIds) result[id] = null;
  if (noteIds.length === 0) return result;

  const notes = await db
    .select({ id: tcfNotes.id, kind: tcfNotes.kind, topic: tcfNotes.topic, point: tcfNotes.point, body: tcfNotes.body })
    .from(tcfNotes)
    .where(
      and(
        eq(tcfNotes.userId, user.id),
        inArray(tcfNotes.id, noteIds),
        eq(tcfNotes.status, "active"),
        IN_NOTEBOOK_REVIEW,
      ),
    );
  if (notes.length === 0) return result;

  try {
    const { items } = await generateReviewItems(
      notes.map((n) => ({ kind: n.kind, topic: isTopicForKind(n.topic, n.kind) ? n.topic : null, point: n.point, body: n.body ?? n.point })),
    );
    const seen = new Set<number>();
    for (const item of items) {
      const note = notes[item.index];
      if (!note || seen.has(item.index)) continue;
      seen.add(item.index);
      result[note.id] = validateReviewItem(item, note.kind);
    }
  } catch (err) {
    console.error("Notebook review generation failed", err);
    for (const id of noteIds) result[id] = null;
  }
  return result;
}

/**
 * Grades one notebook card: a fill-in item by its typed answer (empty = I don't know; a hinted
 * correct answer keeps the box), a choice item by the option picked, or a self-grade when there
 * is no item.
 */
export async function gradeNotebookCard(input: {
  noteId: string;
  item: TcfGeneratedReviewItem | null;
  chosen: number | null;
  typed?: string | null;
  hinted?: boolean;
  selfCorrect: boolean | null;
}): Promise<{ box: number; status: "active" | "mastered"; correct: boolean; accentOnly: boolean }> {
  const { user } = await requireTcfPractice();
  const { noteId, item, chosen, selfCorrect } = input;
  const typed = input.typed ?? null;
  const hinted = input.hinted === true;

  const result = await db.transaction(async (tx) => {
    const now = new Date();
    const [note] = await tx
      .select()
      .from(tcfNotes)
      .where(and(eq(tcfNotes.id, noteId), eq(tcfNotes.userId, user.id)))
      .limit(1)
      .for("update");
    // Other word records are scheduled through word review, never here (IN_NOTEBOOK_REVIEW).
    const inNotebookReview = note && (note.kind !== "vocabulary" || note.sourceMessageId !== null);
    if (!note || !inNotebookReview || note.status !== "active" || note.dueAt.getTime() > now.getTime()) {
      throw new Error("Review card is no longer due");
    }

    let correct: boolean;
    let accentOnly = false;
    let keepBox = false;
    let checked: TcfGeneratedReviewItem | null = null;
    if (item && (item as { format?: string }).format === "cloze") {
      if (typeof typed !== "string" || typed.length > 200) throw new Error("Invalid answer");
      const valid = validateReviewItem(item, note.kind);
      if (!valid || valid.format !== "cloze") throw new Error("Invalid review item");
      checked = valid;
      const verdict = gradeFill(typed, valid.answers[0], valid.answers.slice(1));
      correct = verdict.correct;
      accentOnly = verdict.accentOnly;
      keepBox = hinted && correct;
    } else if (item) {
      // "I don't know" on a generated question: no option chosen, graded as wrong.
      const dontKnow = chosen === null && selfCorrect === false;
      if (!dontKnow && (!Number.isInteger(chosen) || chosen === null || chosen < 0 || chosen > 3)) {
        throw new Error("Invalid answer");
      }
      const valid = validateReviewItem(item, note.kind);
      if (!valid || valid.format === "cloze") throw new Error("Invalid review item");
      checked = valid;
      correct = !dontKnow && chosen === valid.answer;
    } else {
      if (typeof selfCorrect !== "boolean") throw new Error("Invalid self-grade");
      correct = selfCorrect;
    }

    const next = keepBox ? leitnerAfterHint(note.box, now) : leitnerAfter(note.box, correct, now);
    await tx
      .update(tcfNotes)
      .set({ box: next.box, status: next.status, dueAt: next.dueAt ?? note.dueAt, lastReviewedAt: now })
      .where(and(eq(tcfNotes.id, note.id), eq(tcfNotes.userId, user.id)));
    await tx.insert(tcfNoteReviews).values({
      userId: user.id,
      noteId: note.id,
      generated: checked,
      chosen: checked && checked.format !== "cloze" ? chosen : null,
      correct,
      boxBefore: note.box,
      boxAfter: next.box,
      createdAt: now,
    });
    return { box: next.box, status: next.status, correct, accentOnly };
  });

  revalidateNotebookViews();
  return result;
}

export async function dismissNote(noteId: string): Promise<void> {
  const { user } = await requireTcfPractice();
  await db
    .update(tcfNotes)
    .set({ status: "dismissed" })
    .where(and(eq(tcfNotes.id, noteId), eq(tcfNotes.userId, user.id)));
  revalidateNotebookViews();
}

/**
 * A skill page's notebook numbers: cards due for review and active cards listed under the skill.
 * Unsorted due cards are reviewed under Listening, so they count there and not under Reading.
 */
export async function getNotebookSkillCounts(skill: NotebookSkill): Promise<{ due: number; cards: number }> {
  const { user } = await requireTcfPractice();
  const [due, cards] = await Promise.all([
    countDueNotesBySkill(user.id, new Date()),
    countActiveNotesBySkill(user.id, skill),
  ]);
  return { due: due[skill] + (skill === "listening" ? due.unsorted : 0), cards };
}

/** The notebook page's cards: every kind, filtered by source and status. */
export async function getNotebook(source: NotebookSource, status: "active" | "dismissed"): Promise<NotebookListItem[]> {
  const { user } = await requireTcfPractice();
  const items = await listNotebook(user.id, { source, status });
  const ids = [...new Set(items.flatMap((i) => (i.kind === "vocabulary" && i.dictionaryEntryId ? [i.dictionaryEntryId] : [])))];
  const entries = new Map((await entriesByIds(ids)).map((e) => [e.id, e]));
  return items.map((i) =>
    i.kind === "vocabulary" ? { ...i, word: wordRecordView(entries.get(i.dictionaryEntryId ?? "") ?? null, i.sentence) } : i,
  );
}
