import { z } from "zod";

export const COACH_MAX_TURNS = 40;
export const COACH_THREAD_RESEND_LIMIT = 12;

export const CoachAudienceSchema = z.enum(["friend", "colleagues", "public", "formal"]);
export type CoachAudience = z.infer<typeof CoachAudienceSchema>;

export const CoachPronounSchema = z.enum(["tu", "vous", "impersonal"]);
export type CoachPronoun = z.infer<typeof CoachPronounSchema>;

export const CoachPartRoleSchema = z.enum(["opening", "main", "ending"]);
export const CoachPartStatusSchema = z.enum(["todo", "coaching", "done"]);

export const IdeaMapPartSchema = z.object({
  id: z.string().min(1).max(40),
  role: CoachPartRoleSchema,
  ideas: z.array(z.string().min(1).max(300)).min(1).max(8),
  tenses: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        why: z.string().min(1).max(160),
      }),
    )
    .max(4)
    .default([]),
  keyPhrases: z
    .array(
      z.object({
        fr: z.string().min(1).max(120),
        meaning: z.string().min(1).max(160),
        trap: z.string().max(160).optional(),
      }),
    )
    .max(6)
    .default([]),
  connector: z.string().max(60).optional(),
  wordBudget: z.number().int().min(5).max(80),
  status: CoachPartStatusSchema,
});

export const IdeaMapSchema = z.object({
  taskCheck: z.object({
    asks: z.string().min(1).max(300),
    audience: CoachAudienceSchema,
    pronoun: CoachPronounSchema,
    mustCover: z.array(z.string().min(1).max(200)).min(1).max(8),
    wordTarget: z.tuple([z.number().int().min(40).max(120), z.number().int().min(60).max(150)]),
  }),
  parts: z.array(IdeaMapPartSchema).min(1).max(8),
  focusPartId: z.string().nullable(),
});

export type IdeaMap = z.infer<typeof IdeaMapSchema>;
export type IdeaMapPart = z.infer<typeof IdeaMapPartSchema>;

export const UpdateIdeaMapArgsSchema = z.object({
  ideaMap: IdeaMapSchema,
  appendRawIdeas: z.string().max(1500).optional(),
});

export const SuggestSentenceArgsSchema = z.object({
  partId: z.string().min(1).max(40),
  french: z.string().trim().min(1).max(600),
  partDone: z.boolean().optional(),
  nextFocusPartId: z.string().nullable().optional(),
});

export const FinishCoachingArgsSchema = z.object({
  summaryNote: z.string().max(300).optional(),
});

export type CoachSessionStatus = "active" | "completed" | "abandoned";

/** A sentence the coach accepted; it reaches the article only when the learner adds it. */
export type CoachSuggestion = { id: string; partId: string; french: string };

/** One entry of the learner's article. Only the learner's own actions change the article. */
export type CoachArticleEntry = { id: string; partId: string | null; text: string; suggestionId: string | null };

export type CoachStreamEvent =
  | { type: "tool_status"; label: string }
  | { type: "idea_map"; ideaMap: IdeaMap; sessionStatus: CoachSessionStatus }
  | { type: "suggestion"; suggestion: CoachSuggestion }
  | { type: "delta"; text: string }
  | { type: "done"; messageId: string; turnCount: number }
  | { type: "error"; message?: string };

export function encodeCoachEvent(event: CoachStreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

export function parseCoachEvents(buffer: string): { events: CoachStreamEvent[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: CoachStreamEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as CoachStreamEvent;
      if (
        parsed &&
        (parsed.type === "tool_status" ||
          parsed.type === "idea_map" ||
          parsed.type === "suggestion" ||
          parsed.type === "delta" ||
          parsed.type === "done" ||
          parsed.type === "error")
      ) {
        events.push(parsed);
      }
    } catch {
      // Skip malformed NDJSON lines without aborting the stream.
    }
  }
  return { events, rest };
}
