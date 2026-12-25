import "server-only";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { failed, guarded, json } from "@/lib/connector/results";
import type { SpeakingBankTache } from "./constants";
import { PRACTICE_GOAL_CODES, PRACTICE_GOALS, type PracticeGoalCode } from "./practice";
import { loadPracticeTask, savePractice } from "./practice-service";

const MAX_CORRECTIONS = 3;
const MAX_TEXT = 200;

/** How the examiner behaves. It is here and not in a prompt because every client reads tool descriptions. */
const PRACTICE_DESCRIPTION = `Returns one TCF Canada speaking prompt from the user's Sundew bank to practise with you as the examiner. There is no time limit. If the user did not say which Tâche, ask: 2 (they question you to get information) or 3 (they defend an opinion).

Show the French prompt; give the translation only if asked. If lastFocus is not empty, remind the user of its first line. Let them prepare as long as they like, and ask them to answer in short parts, one idea per message. Then stay in role, in French, until the goals are met or they stop.

Tâche 2: you are the person the prompt's "je" describes. The user opens and leads. Answer only what was asked, in one or two sentences, with invented but consistent details, and never offer everything at once. Once per practice, give a vague answer or ask something back, so they have to react. Use tu or vous as the situation requires. Goals: at least five questions on different points; at least two follow-ups that build on an answer; a proper opening and closing.

Tâche 3: you are an examiner who does not simply listen. Interrupt at least twice, the first time before the first argument is complete: ask what a word means, contradict, or, when an answer sounds learned by heart, ask something they cannot have prepared. Never announce it, and use at most two sentences. Goals: a clear position; two arguments, each with a concrete example; one objection answered by granting part of it and then defending the position; a closing sentence.

Do not interrupt if the user asks you not to. Count the goals silently. Do not correct during the role-play; if a sentence cannot be understood, say so in role. If they are stuck, help one step at a time: an easier question, then three to five key words, then one sentence frame with a gap. Never give a finished answer, not even at the end: improve their own sentences instead.

Afterwards leave the role and write in the user's language, with French examples: which goals were met; at most three corrections, those that block understanding first; then have them say the weakest part again. Give no score or level, and do not judge pronunciation or fluency, because you only see text. Finish with record_speaking_practice, then name the one thing to work on next time and give the link.`;

const SAVE_DESCRIPTION = `Saves one finished speaking practice to Sundew. Call it once, after the user has said the weakest part again, or when they stop early. Do not call it if they never answered. Saving again with the same practiceId replaces the first save, so practising the same prompt again needs a new practiceId: call get_speaking_task with repeat and words from its title. Report what they showed, not what they meant to do. Write why and nextFocus in English; keep said and better in French.`;

const shortText = z.string().trim().min(1).max(MAX_TEXT);

function goalLabels(tache: SpeakingBankTache, codes: readonly PracticeGoalCode[]): string[] {
  return PRACTICE_GOALS[tache].filter((goal) => codes.includes(goal.code)).map((goal) => goal.label);
}

function practiceLink(practiceId: string): string | null {
  const origin = process.env.BETTER_AUTH_URL;
  return origin ? new URL(`/speaking/practice/${practiceId}`, origin).href : null;
}

/** The connector's TCF speaking tools (`/api/mcp`). */
export function registerSpeakingTools(server: McpServer, userId: string): void {
  server.registerTool(
    "get_speaking_task",
    {
      title: "Get a speaking prompt",
      description: PRACTICE_DESCRIPTION,
      inputSchema: {
        tache: z.union([z.literal(2), z.literal(3)]).describe("Which part of the exam to practise."),
        topic: z.string().trim().min(1).max(80).optional().describe("Only when the user names a topic: one or two words, in French or English."),
        repeat: z.boolean().optional().describe("True when the user wants a prompt they already practised with you."),
        skip: z.string().uuid().optional().describe("When the user asks for another prompt: the id of the one you just showed."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (request) =>
      guarded(async () => {
        const result = await loadPracticeTask(userId, request);
        if (result.found) {
          const { practiceId, task, practised, lastFocus } = result;
          return json({ practiceId, task, timesPractised: practised, lastFocus });
        }
        return json({
          note: request.repeat
            ? "The user has not practised a matching prompt with you yet. Offer a new one: call this again without repeat."
            : "No prompt matches this topic. Offer these categories, or try another word in French or English.",
          categories: result.categories,
        });
      }),
  );

  server.registerTool(
    "record_speaking_practice",
    {
      title: "Save speaking practice",
      description: SAVE_DESCRIPTION,
      inputSchema: {
        practiceId: z.string().uuid().describe("The practiceId from get_speaking_task."),
        taskId: z.string().uuid().describe("The task's id from get_speaking_task."),
        met: z
          .array(z.enum(PRACTICE_GOAL_CODES))
          .max(PRACTICE_GOAL_CODES.length)
          .describe(
            "The goals the user met; empty if none. " +
              "Tâche 2: five_questions, follow_ups, open_close. Tâche 3: position, two_arguments, objection, closing.",
          ),
        corrections: z
          .array(
            z.object({
              said: shortText.describe("What the user said, in French."),
              better: shortText.describe("The same idea in correct French."),
              why: shortText.describe("The reason, in English."),
            }),
          )
          .max(MAX_CORRECTIONS)
          .describe("The corrections you gave, most important first; empty if none."),
        nextFocus: shortText.describe("One thing to work on next time, in English."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (input) =>
      guarded(async () => {
        const result = await savePractice(userId, input);
        if (result.saved) {
          const link = practiceLink(input.practiceId);
          return json({
            saved: true,
            goalsMet: goalLabels(result.tache, result.met),
            goalsMissing: goalLabels(result.tache, result.missing),
            ...(link && { link }),
          });
        }
        switch (result.reason) {
          case "unknown_task":
            return failed("No speaking prompt has this id. Use the task id from get_speaking_task.");
          case "wrong_goals":
            return failed(`These goals belong to the other Tâche: ${result.wrong.join(", ")}. Send only goals of Tâche ${result.tache}.`);
          case "id_taken":
            return failed("This practiceId cannot be used. Call get_speaking_task again and save with its new practiceId.");
        }
      }),
  );
}
