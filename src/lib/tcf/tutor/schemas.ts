import { z } from "zod";
import type { TcfClozeItem, TcfGeneratedReviewItem, TcfNoteKind } from "@/lib/db/schema";
import { COMPREHENSION_TAG_IDS, isComprehensionTag, type ComprehensionTag } from "../tags";
import { findVocabularyDuplicate, type NoteLine } from "../notebook/rules";
import { isTopicForKind, type NoteTopic } from "../notebook/topics";

export const NOTE_KINDS = ["vocabulary", "grammar", "hearing", "comprehension"] as const;
const KINDS = NOTE_KINDS;
/** What the learner may type as the focus of a redone draft, in characters. */
export const FOCUS_MAX = 120;
/** A record's note, in characters. */
export const BODY_MAX = 2500;
/** Maximum number of points proposed from a single tutor exchange. */
export const MAX_PROPOSAL_ITEMS = 6;

export const ProposalCardSchema = z.object({
  kind: z.enum(KINDS),
  comprehension_tag: z.enum(COMPREHENSION_TAG_IDS as [ComprehensionTag, ...ComprehensionTag[]]).nullable(),
  point: z.string(),
  body: z.string(),
  lemma: z.string().nullable(),
  by_ear: z.boolean().nullable(),
  sentence: z.string().nullable(),
  topic: z.string().nullable(),
});

export type ProposalCard = z.infer<typeof ProposalCardSchema>;

/**
 * Structured-output shape: cards and duplicate_indices are separate non-nullable arrays so
 * constrained-decoding models cannot emit `{ result: "card", card: null }` and drop a valid card.
 */
export const ProposalSchema = z.object({
  cards: z.array(ProposalCardSchema),
  duplicate_indices: z.array(z.number()),
});
export type Proposal = z.infer<typeof ProposalSchema>;

export const CardDraftSchema = z
  .object({
    kind: z.enum(KINDS),
    point: z.string().min(1).max(160),
    body: z.string().min(1).max(BODY_MAX),
    lemma: z.string().max(80).nullable(),
    byEar: z.boolean(),
    comprehensionTag: z.string().refine(isComprehensionTag).nullable(),
    sentence: z.string().max(500).nullable(),
    topic: z.string().nullable(),
  })
  .superRefine((d, ctx) => {
    if (d.topic !== null && !isTopicForKind(d.topic, d.kind)) {
      ctx.addIssue({ code: "custom", path: ["topic"], message: "Topic does not belong to this kind" });
    }
  });
export type CardDraft = {
  kind: TcfNoteKind;
  point: string;
  /** The record: an English Markdown explanation with examples. */
  body: string;
  lemma: string | null;
  byEar: boolean;
  comprehensionTag: ComprehensionTag | null;
  sentence: string | null;
  topic: NoteTopic | null;
};

export type CardProposalItem =
  | { type: "draft"; draft: CardDraft }
  | { type: "duplicate"; noteId: string; point: string };

export type CardProposalResult =
  | { type: "none" }
  | { type: "items"; items: CardProposalItem[] };

const clean = (s: string | null) => s?.normalize("NFC").trim() || null;
const dedupeKey = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

function normalizeCard(c: ProposalCard, existing: NoteLine[]): CardProposalItem | null {
  const isVocab = c.kind === "vocabulary";
  const lemma = isVocab ? (clean(c.lemma)?.slice(0, 80) ?? null) : null;
  if (isVocab) {
    if (!lemma) return null;
    const dup = findVocabularyDuplicate(existing, lemma);
    if (dup) return { type: "duplicate", noteId: dup.id, point: dup.point };
  }

  const parsed = CardDraftSchema.safeParse({
    kind: c.kind,
    // Long fields are cut rather than lost: dropping a card would read as "Nothing to save here".
    point: (clean(c.point) ?? "").slice(0, 160),
    body: (clean(c.body) ?? "").slice(0, BODY_MAX),
    lemma,
    byEar: isVocab && c.by_ear === true,
    comprehensionTag: isComprehensionTag(c.comprehension_tag) ? c.comprehension_tag : null,
    sentence: isVocab ? (clean(c.sentence)?.slice(0, 500) ?? null) : null,
    topic: isTopicForKind(c.topic, c.kind) ? c.topic : null,
  });
  return parsed.success ? { type: "draft", draft: parsed.data as CardDraft } : null;
}

export function normalizeProposal(raw: Proposal, existing: NoteLine[]): CardProposalResult {
  const items: CardProposalItem[] = [];
  const seenDuplicates = new Set<string>();
  const seenLemmas = new Set<string>();
  const seenPoints = new Set<string>();

  for (const card of raw.cards) {
    if (items.length >= MAX_PROPOSAL_ITEMS) break;
    const normalized = normalizeCard(card, existing);
    if (!normalized) continue;
    if (normalized.type === "duplicate") {
      if (seenDuplicates.has(normalized.noteId)) continue;
      seenDuplicates.add(normalized.noteId);
      items.push(normalized);
    } else {
      const pointKey = `${normalized.draft.kind}:${dedupeKey(normalized.draft.point)}`;
      if (seenPoints.has(pointKey)) continue;
      if (normalized.draft.kind === "vocabulary" && normalized.draft.lemma) {
        const lKey = dedupeKey(normalized.draft.lemma);
        if (seenLemmas.has(lKey)) continue;
        seenLemmas.add(lKey);
      }
      seenPoints.add(pointKey);
      items.push(normalized);
    }
  }

  for (const index of raw.duplicate_indices) {
    if (items.length >= MAX_PROPOSAL_ITEMS) break;
    const note = Number.isInteger(index) ? existing[index] : undefined;
    if (!note || seenDuplicates.has(note.id)) continue;
    seenDuplicates.add(note.id);
    items.push({ type: "duplicate", noteId: note.id, point: note.point });
  }

  return items.length > 0 ? { type: "items", items } : { type: "none" };
}

/** One object shape for both item formats (structured outputs need one); unused fields are null. */
export const ReviewBatchSchema = z.object({
  items: z.array(
    z.object({
      index: z.number(),
      format: z.enum(["choice", "cloze"]),
      stem: z.string().nullable(),
      options: z.array(z.string()).nullable(),
      answer: z.number().nullable(),
      instruction: z.string().nullable(),
      sentence: z.string().nullable(),
      en: z.string().nullable(),
      answers: z.array(z.string()).nullable(),
      spoken: z.string().nullable(),
    }),
  ),
});

export const CLOZE_BLANK = "___";
const CLOZE_ANSWER_MAX = 40;
const looseText = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr");

/** Whether `needle` appears in `text` as whole words ("le" is not in "Complete"). */
function containsWords(text: string, needle: string): boolean {
  const t = looseText(text);
  const n = looseText(needle);
  for (let i = t.indexOf(n); i >= 0; i = t.indexOf(n, i + 1)) {
    const before = t[i - 1] ?? "";
    const after = t[i + n.length] ?? "";
    if (!/[\p{L}\p{M}]/u.test(before) && !/[\p{L}\p{M}]/u.test(after)) return true;
  }
  return false;
}

/**
 * A fill-in item: exactly one blank, one to three short answers, none of them given away by the
 * instruction, and English. Comprehension cards never take one. On a hearing card `spoken` must
 * be the sentence with the first answer filled in; on other cards it is dropped.
 */
function validateClozeItem(r: Record<string, unknown>, kind: TcfNoteKind): TcfClozeItem | null {
  if (kind === "comprehension") return null;
  const str = (v: unknown) => (typeof v === "string" ? v.normalize("NFC").trim() : "");
  const instruction = str(r.instruction);
  const sentence = str(r.sentence);
  const en = str(r.en);
  if (!instruction || !en || sentence.split(CLOZE_BLANK).length !== 2) return null;
  if (!Array.isArray(r.answers) || r.answers.length < 1 || r.answers.length > 3) return null;
  const answers = r.answers.map(str);
  if (answers.some((a) => !a || a.length > CLOZE_ANSWER_MAX)) return null;
  if (answers.some((a) => containsWords(instruction, a))) return null;
  let spoken: string | null = null;
  if (kind === "hearing") {
    spoken = str(r.spoken);
    if (looseText(spoken) !== looseText(sentence.replace(CLOZE_BLANK, answers[0]))) return null;
  }
  return { format: "cloze", instruction, sentence, en, answers, spoken };
}

/** A generated review item is usable only if it has 4 distinct options and a valid key. */
export function validateReviewItem(raw: unknown, kind: TcfNoteKind): TcfGeneratedReviewItem | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.format === "cloze") return validateClozeItem(r, kind);
  const stem = typeof r.stem === "string" ? r.stem.trim() : "";
  if (!stem) return null;
  if (!Array.isArray(r.options) || r.options.length !== 4) return null;
  const options = r.options.map((o) => (typeof o === "string" ? o.trim() : ""));
  if (options.some((o) => !o)) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return null;
  if (typeof r.answer !== "number" || !Number.isInteger(r.answer) || r.answer < 0 || r.answer > 3) return null;
  let spoken: string | null = null;
  if (kind === "hearing") {
    spoken = typeof r.spoken === "string" ? r.spoken.trim() : "";
    if (!spoken) return null;
  }
  return { stem, options, answer: r.answer, spoken };
}
