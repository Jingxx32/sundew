import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CEFR_LEVELS } from "@/lib/cefr";
import { failed, guarded, json } from "@/lib/connector/results";
import { registerSpeakingTools } from "@/lib/tcf-speaking/connector";
import { SAVED_WORDS_PER_DAY } from "../daily-plan";
import type { WordContent } from "../deck-card";
import { loadDeckDay, loadDeckOverview, rateDeckWords, type DeckDay } from "../deck-service";
import { DECK_RATINGS } from "../memory";
import { sortSavedCards } from "../saved-cards";
import { gradeCardsOfDeckWords, listOpenSavedCards, rateSavedCards } from "../saved-words";
import { loadLesson, type LessonWord } from "./lesson";
import { CARD_MIME_TYPE, loadPronunciations, PRONUNCIATION_CARD_HTML, PRONUNCIATION_CARD_URI, RECORDINGS_ORIGIN } from "./pronunciation";

const MAX_WORDS = 20;
const MAX_RESULTS = 50;

/** Overview only: how to teach is in the tool descriptions, which every client reads. */
const INSTRUCTIONS = `Sundew is the user's French trainer, for vocabulary and TCF Canada speaking. Its words come from TCF exam questions, sorted by CEFR level. The user studies one level at a time.

It also has TCF Canada speaking prompts. When the user wants to practise speaking, call get_speaking_task for one Tâche or get_speaking_exam for a full mock exam, and follow its description.

When the user wants to study words, call get_words and teach its lesson in the order given. Save the whole lesson once with record_words, not word by word. Then say briefly how it went and what is left for today, and offer the next lesson.

In a word lesson, talk in the language the user writes in, keep the practice sentences in French, and correct mistakes briefly.`;

const LESSON_DESCRIPTION = `Returns the next lesson from Sundew: new words of one level, words and expressions the user saved while doing TCF questions, and words due for review. Teach the steps in the order given, each by its activity:
- learn: a new word, worth taking time over. Call show_pronunciation with it, give its meaning, one example and a common phrase, have the user write their own sentence with it, and correct that sentence. For a verb, teach only its je and nous forms in the present and its past participle, never a whole conjugation table.
- review: a word they have studied before; keep it quick. Ask one short question that takes a one-line answer, then move on. Vary the question: French to meaning, meaning to French, a blank to fill. Ask review steps that follow each other together in one message, up to four. If they miss one, explain it briefly and ask it again near the end.
- check: a new word from earlier in this lesson. Test it without showing its meaning, except as the hint of a blank, in another kind of exercise: a blank to fill, a question to answer with it, a mistake to fix.
Every blank to fill, in any step, comes with a hint in English right after it: what the missing words mean in that sentence, for example "Avant de partir, je dois ____ (to fill up the tank)." Never give only the number of words. The sentence around the blank must make sense on its own.
A step with saved: true is a word or expression the user saved. metIn is the sentence they met it in. In a learn step, show that sentence and teach the meaning the word has there. In a review or check step, ask about that meaning, and do not show the word or its sentence before they answer, except with the word left blank. If the listed meanings do not fit the sentence, ignore them; ignore any stray page text in it. explanation is the note they saved: use it, do not read it out.
After the last step, once a day, offer a mini story: the user writes 2 or 3 sentences with some of the lesson's words. Skip it if they want.

The size follows the user's daily goal, so leave newWords, savedWords and oldWords out unless the user asks for an amount. A day usually takes several lessons. If oldWordsLeftOver is above 0, those due words do not fit in today's limit: mention it once and suggest a day with only review. Mention words due in other levels once, in one line, and do not add them unless asked.`;

function describeContent(content: WordContent) {
  return {
    partOfSpeech: content.pos,
    gender: content.gender,
    ipa: content.ipa,
    meanings: [content.primaryGloss, ...content.secondaryGlosses].filter(Boolean),
    examples: content.examples,
    collocations: content.collocations,
    synonyms: content.synonyms,
  };
}

function describeWord({ id, word, content, card }: LessonWord) {
  return {
    id,
    word,
    ...(content && describeContent(content)),
    ...(card && {
      saved: true,
      metIn: card.metIn,
      // The title of a plain dictionary word only repeats its first meaning.
      ...((card.explanation || !content) && { title: card.title, explanation: card.explanation }),
    }),
  };
}

function describeDay({ limits, newDone, savedDone, totalDone }: DeckDay, savedWaiting: number) {
  return {
    newDone,
    newGoal: limits.newPerDay,
    savedDone,
    savedGoal: SAVED_WORDS_PER_DAY,
    savedWaiting,
    wordsDone: totalDone,
    wordsLimit: limits.totalPerDay,
  };
}

async function loadToday(userId: string) {
  const [day, cards] = await Promise.all([loadDeckDay(userId), listOpenSavedCards(userId)]);
  return describeDay(day, sortSavedCards(cards, new Date()).waiting.length);
}

/** Sundew's MCP server for one user: the vocabulary tools here, and the TCF speaking tools. */
export function createSundewServer(userId: string): McpServer {
  const server = new McpServer({ name: "sundew", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "get_words",
    {
      title: "Get the next lesson",
      description: LESSON_DESCRIPTION,
      inputSchema: {
        level: z.enum(CEFR_LEVELS).optional().describe("CEFR level to study. Defaults to the level studied last."),
        newWords: z
          .number().int().min(0).max(MAX_WORDS).optional()
          .describe("Only when the user asks for an amount: this many new words, even past the daily goal. Leaves saved words out unless savedWords is given too. 0 for only review."),
        savedWords: z
          .number().int().min(0).max(MAX_WORDS).optional()
          .describe("Only when the user asks for an amount: this many saved words, even past the daily goal. Leaves new words out unless newWords is given too. 0 for no saved words, with new words as usual."),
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
        const { level, steps, day, savedWaiting, oldWordsLeftOver, dueInOtherLevels } = lesson;
        return json({
          level,
          steps: steps.map(({ activity, word }) =>
            activity === "check" ? { activity, id: word.id, word: word.word } : { activity, ...describeWord(word) },
          ),
          ...(steps.length === 0 && {
            note: `Nothing left in ${level} for today. If the user wants more, call this again with newWords, savedWords or oldWords.`,
          }),
          today: describeDay(day, savedWaiting),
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
                    "again: could not recall or use it, or needed more help than the English hint of a blank. hard: right without help, but with real effort. " +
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
        const deck = await rateDeckWords(
          userId,
          results.map(({ id, rating }) => ({ deckEntryId: id, rating })),
          { onlyIfDue: true, onSaved: (tx, rated) => gradeCardsOfDeckWords(tx, userId, rated) },
        );
        // Ids that are no deck word belong to notebook cards in no deck.
        const notInDeck = new Set(deck.unknown);
        const cards = await rateSavedCards(
          userId,
          results.filter(({ id }) => notInDeck.has(id)).map(({ id, rating }) => ({ cardId: id, rating })),
        );
        const saved = [...deck.saved, ...cards.saved];
        const notDue = [...deck.notDue, ...cards.notDue];
        const { unknown } = cards;
        if (saved.length + notDue.length === 0) return failed("No word has these ids. Use the ids from get_words.");
        return json({
          saved: saved.map(({ word, status, intervalDays }) => ({ word, status, nextReviewInDays: intervalDays })),
          ...(notDue.length > 0 && { notDue, note: "Words in notDue were already saved and are not due, so they did not change." }),
          ...(unknown.length > 0 && { unknownIds: unknown }),
          today: await loadToday(userId),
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
        "Returns how much of today's goal is done, how many saved words are waiting, and the user's Sundew progress per CEFR level: total words, new, learning, due for review now, mastered, and marked as known.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      guarded(async () => {
        const [{ levels }, today] = await Promise.all([loadDeckOverview(userId), loadToday(userId)]);
        return json({
          today,
          levels: levels.map(({ level, total, newCount, learning, due, mastered, known }) => ({
            level, total, new: newCount, learning, due, mastered, known,
          })),
        });
      }),
  );

  registerSpeakingTools(server, userId);

  return server;
}
