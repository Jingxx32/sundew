import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { CEFR_LEVELS } from "@/lib/cefr";
import type { DeckStudyCard } from "../deck-card";
import { loadDeckDay, loadDeckOverview, rateDeckWords, type DeckDay } from "../deck-service";
import { DECK_RATINGS } from "../memory";
import { loadLesson } from "./lesson";
import { CARD_MIME_TYPE, loadPronunciations, PRONUNCIATION_CARD_HTML, PRONUNCIATION_CARD_URI, RECORDINGS_ORIGIN } from "./pronunciation";

const MAX_WORDS = 20;
const MAX_RESULTS = 50;

/** Overview only: how to teach is in the tool descriptions, which every client reads. */
const INSTRUCTIONS = `Sundew is the user's French vocabulary trainer. Its words come from TCF exam questions, sorted by CEFR level. The user studies one level at a time.

When the user wants to study, call get_words and teach its lesson in the order given. Save the whole lesson once with record_words, not word by word. Then say briefly how it went and what is left for today, and offer the next lesson.

Talk in the language the user writes in, keep the practice sentences in French, and correct mistakes briefly.`;

const LESSON_DESCRIPTION = `Returns the next lesson from the user's Sundew decks: new words mixed with words due for review, all from one level. Teach the steps in the order given, each by its activity:
- learn: a new word, worth taking time over. Call show_pronunciation with it, give its meaning, one example and a common phrase, have the user write their own sentence with it, and correct that sentence. For a verb, teach only its je and nous forms in the present and its past participle, never a whole conjugation table.
- review: a word they have studied before; keep it quick. Ask one short question that takes a one-line answer, then move on. Vary the question: French to meaning, meaning to French, a blank to fill. Ask review steps that follow each other together in one message, up to four. If they miss one, explain it briefly and ask it again near the end.
- check: a new word from earlier in this lesson. Test it without showing its meaning, in another kind of exercise: a blank to fill, a question to answer with it, a mistake to fix.
After the last step, once a day, offer a mini story: the user writes 2 or 3 sentences with some of the lesson's words. Skip it if they want.

The size follows the user's daily goal, so leave newWords and oldWords out unless the user asks for an amount. A day usually takes several lessons. If oldWordsLeftOver is above 0, those due words do not fit in today's limit: mention it once and suggest a day with only review. Mention words due in other levels once, in one line, and do not add them unless asked.`;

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
    partOfSpeech: card.pos,
    gender: card.gender,
    ipa: card.ipa,
    meanings: [card.primaryGloss, ...card.secondaryGlosses].filter(Boolean),
    examples: card.examples,
    collocations: card.collocations,
    synonyms: card.synonyms,
  };
}

function describeDay({ limits, newDone, totalDone }: DeckDay) {
  return { newDone, newGoal: limits.newPerDay, wordsDone: totalDone, wordsLimit: limits.totalPerDay };
}

/** The tools Claude gets for one learner's leveled decks. */
export function createVocabularyServer(userId: string): McpServer {
  const server = new McpServer({ name: "sundew-vocabulary", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "get_words",
    {
      title: "Get the next lesson",
      description: LESSON_DESCRIPTION,
      inputSchema: {
        level: z.enum(CEFR_LEVELS).optional().describe("CEFR level to study. Defaults to the level studied last."),
        newWords: z
          .number().int().min(0).max(MAX_WORDS).optional()
          .describe("Only when the user asks for an amount: this many new words, even past the daily goal. 0 for only review."),
        oldWords: z
          .number().int().min(0).max(MAX_WORDS).optional()
          .describe("Only when the user asks for an amount: this many due words, even past the daily limit. 0 for only new words."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (request) =>
      guarded(async () => {
        const lesson = await loadLesson(userId, request);
        if (!lesson) return failed("Ask the user which level to study: A1, A2, B1, B2, C1 or C2.");
        const { level, steps, day, oldWordsLeftOver, dueInOtherLevels } = lesson;
        return json({
          level,
          steps: steps.map(({ activity, word }) =>
            activity === "check" ? { activity, id: word.deckEntryId, word: word.lemma } : { activity, ...describeWord(word) },
          ),
          ...(steps.length === 0 && {
            note: `Nothing left in ${level} for today. If the user wants more, call this again with newWords or oldWords.`,
          }),
          today: describeDay(day),
          ...(oldWordsLeftOver > 0 && { oldWordsLeftOver }),
          ...(dueInOtherLevels.length > 0 && { dueInOtherLevels }),
        });
      }),
  );

  server.registerTool(
    "record_words",
    {
      title: "Save word results",
      description:
        "Saves how the user did on a lesson's words and schedules each word's next review in Sundew. " +
        "Call it once, when the lesson is finished or the user wants to stop, with every word practised; not after each word. " +
        "A word counts once until it is due again, so repeating the call changes nothing.",
      inputSchema: {
        results: z
          .array(
            z.object({
              id: z.string().uuid().describe("The word's id from get_words."),
              rating: z
                .enum([...DECK_RATINGS, "known"])
                .describe(
                  "What the user showed, not what they say they know: for a review step their first answer, for a new word its check step. " +
                    "again: could not recall or use it, or needed a hint. hard: right without help, but with real effort. " +
                    "good: right without help. easy: right at once, with no effort. " +
                    "known: the user asks to skip it because they already know it; it is never reviewed again.",
                ),
            }),
          )
          .min(1)
          .max(MAX_RESULTS)
          .describe("One entry per word."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    ({ results }) =>
      guarded(async () => {
        const { saved, notDue, unknown } = await rateDeckWords(
          userId,
          results.map(({ id, rating }) => ({ deckEntryId: id, rating })),
          { onlyIfDue: true },
        );
        if (unknown.length === results.length) return failed("No deck word has these ids. Use the ids from get_words.");
        return json({
          saved: saved.map(({ word, status, intervalDays }) => ({ word, status, nextReviewInDays: intervalDays })),
          ...(notDue.length > 0 && { notDue, note: "Words in notDue were already saved and are not due, so they did not change." }),
          ...(unknown.length > 0 && { unknownIds: unknown }),
          today: describeDay(await loadDeckDay(userId)),
        });
      }),
  );

  server.registerResource(
    "pronunciation-card",
    PRONUNCIATION_CARD_URI,
    { title: "Pronunciation card", mimeType: CARD_MIME_TYPE },
    () => ({
      contents: [
        {
          uri: PRONUNCIATION_CARD_URI,
          mimeType: CARD_MIME_TYPE,
          text: PRONUNCIATION_CARD_HTML,
          _meta: { ui: { csp: { resourceDomains: [RECORDINGS_ORIGIN] }, prefersBorder: true } },
        },
      ],
    }),
  );

  server.registerTool(
    "show_pronunciation",
    {
      title: "Hear the pronunciation",
      description:
        "Shows a small card in the chat with a play button and a slow button for each French word, so the user can hear it. " +
        "Use it for every new word when you start teaching it, and whenever the user wants to hear something. " +
        "Do not use it for a word whose French form the user still has to find. " +
        "The card speaks for itself: do not repeat its links. Only where no card can be shown, such as Claude Code, give the recording as a link.",
      inputSchema: {
        texts: z
          .array(z.string().trim().min(1).max(200))
          .min(1)
          .max(10)
          .describe("French words as get_words spells them, or short French sentences. Words have a human recording; sentences use the device's voice."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: PRONUNCIATION_CARD_URI }, "ui/resourceUri": PRONUNCIATION_CARD_URI },
    },
    ({ texts }) =>
      guarded(async () => {
        const items = await loadPronunciations(texts);
        return { ...json({ items }), structuredContent: { items } };
      }),
  );

  server.registerTool(
    "get_progress",
    {
      title: "Get vocabulary progress",
      description:
        "Returns how much of today's goal is done, and the user's Sundew progress per CEFR level: total words, new, learning, due for review now, mastered, and marked as known.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      guarded(async () => {
        const [{ levels }, day] = await Promise.all([loadDeckOverview(userId), loadDeckDay(userId)]);
        return json({
          today: describeDay(day),
          levels: levels.map(({ level, total, newCount, learning, due, mastered, known }) => ({
            level, total, new: newCount, learning, due, mastered, known,
          })),
        });
      }),
  );

  return server;
}
