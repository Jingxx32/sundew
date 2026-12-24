import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/cefr";
import type { DeckStudyCard } from "../deck-card";
import { loadDeckOverview, loadStudyCards, rateDeckWord } from "../deck-service";

const DEFAULT_WORDS = 10;
const MAX_WORDS = 20;
const DAY_MS = 86_400_000;

/** How to run a lesson. What the ratings mean is in `record_word`, which every client reads. */
const INSTRUCTIONS = `Sundew is the user's French vocabulary trainer. Its words come from TCF exam questions, sorted by CEFR level.

To run a lesson, call get_words, then teach one word at a time in conversation:
- New word: give its meaning and one example, then have the user write or say a sentence of their own with it.
- Due word: see first whether the user can recall or use it without help.
- Correct mistakes briefly, and bring earlier words back in later sentences.
- Call record_word as soon as a word is finished, before starting the next one.

Talk in the language the user writes in, and keep the practice sentences in French.`;

function json(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

function failed(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** The library sends a thrown message to the chat, and a database error carries its query. */
async function guarded(task: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await task();
  } catch (error) {
    console.error("[vocabulary connector]", error);
    return failed("Sundew could not be reached. Try again in a moment.");
  }
}

function describeWord(card: DeckStudyCard) {
  return {
    id: card.deckEntryId,
    word: card.lemma,
    status: card.status === null ? "new" : "due",
    level: card.level,
    partOfSpeech: card.pos,
    gender: card.gender,
    ipa: card.ipa,
    meanings: [card.primaryGloss, ...card.secondaryGlosses].filter(Boolean),
    examples: card.examples,
    collocations: card.collocations,
    synonyms: card.synonyms,
  };
}

/** Due words first, then unseen ones by frequency. Unseen words need a level. */
async function loadLessonCards(
  userId: string,
  { level, count, only }: { level?: CefrLevel; count: number; only?: "new" | "due" },
): Promise<DeckStudyCard[]> {
  const due = only === "new" ? [] : await loadStudyCards(userId, { level, mode: "review", limit: count });
  const missing = count - due.length;
  if (only === "due" || !level || missing === 0) return due;
  return [...due, ...(await loadStudyCards(userId, { level, mode: "learn", limit: missing }))];
}

/** The tools Claude gets for one learner's leveled decks. */
export function createVocabularyServer(userId: string): McpServer {
  const server = new McpServer({ name: "sundew-vocabulary", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "get_words",
    {
      title: "Get words to learn",
      description:
        "Returns French words from the user's Sundew decks to teach or review in the chat, with meanings and examples. " +
        "With a level: words due for review first, then new words, most frequent first. " +
        "Without a level: only words due for review, from every level. A word stays available until record_word is called for it.",
      inputSchema: {
        level: z.enum(CEFR_LEVELS).optional().describe("CEFR level of the deck. Required to get new words."),
        count: z.number().int().min(1).max(MAX_WORDS).default(DEFAULT_WORDS).describe("How many words to return."),
        only: z.enum(["new", "due"]).optional().describe("Set only when the user wants just new words or just reviews."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ level, count, only }) =>
      guarded(async () => {
        if (only === "new" && !level) return failed("New words need a level: A1, A2, B1, B2, C1 or C2.");
        const cards = await loadLessonCards(userId, { level, count, only });
        if (cards.length > 0) return json({ words: cards.map(describeWord) });
        return json({
          words: [],
          note: level
            ? `Nothing to study in ${level} with these options.`
            : "No words are due. Pass a level to get new words.",
        });
      }),
  );

  server.registerTool(
    "record_word",
    {
      title: "Record a word result",
      description:
        "Saves how the user did on one word and schedules its next review in Sundew. Call it once per word, when the word is finished. " +
        "A word counts once until it is due again; repeating the call changes nothing.",
      inputSchema: {
        id: z.string().uuid().describe("The word's id from get_words."),
        rating: z
          .enum(["again", "hard", "good", "known"])
          .describe(
            "What the user showed, not what they say they know. good: recalled or used it correctly without help. " +
              "hard: right only after a hint. again: could not recall or use it. " +
              "known: the user asks to skip it because they already know it; it is never reviewed again.",
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    ({ id, rating }) =>
      guarded(async () => {
        const result = await rateDeckWord(userId, { deckEntryId: id, rating }, { onlyIfDue: true });
        if (!result) return failed("No deck word has this id. Use an id from get_words.");
        const wait = result.dueAt && Math.max(0, Math.ceil((result.dueAt.getTime() - Date.now()) / DAY_MS));
        return json({
          recorded: result.recorded,
          ...(result.recorded ? {} : { note: "This word is not due, so nothing changed." }),
          status: result.status,
          nextReviewInDays: wait,
        });
      }),
  );

  server.registerTool(
    "get_progress",
    {
      title: "Get vocabulary progress",
      description:
        "Returns the user's Sundew progress per CEFR level: total words, new, learning, due for review now, mastered, and marked as known.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      guarded(async () => {
        const { levels } = await loadDeckOverview(userId);
        return json({
          levels: levels.map(({ level, total, newCount, learning, due, mastered, known }) => ({
            level, total, new: newCount, learning, due, mastered, known,
          })),
        });
      }),
  );

  return server;
}
