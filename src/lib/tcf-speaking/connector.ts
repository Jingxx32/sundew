import "server-only";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { failed, guarded, json } from "@/lib/connector/results";
import type { SpeakingTache } from "./constants";
import { MAX_CORRECTIONS, PRACTICE_GOAL_CODES, PRACTICE_GOALS, type PracticeGoalCode } from "./practice";
import { loadExam, loadInterview, loadPracticeTask, savePractice } from "./practice-service";
import { levelForMark, levelLabel, nclcLabel, SPEAKING_GRID, SPEAKING_LEVELS } from "./rating";

const MAX_TEXT = 300;
const MAX_SUMMARY = 600;

/** How the examiner behaves. It is here and not in a prompt because every client reads tool descriptions. */
const PRACTICE_DESCRIPTION = `Returns one TCF Canada speaking task from Sundew to practise with you as the examiner: three themes for Tâche 1, or one prompt from the user's bank for Tâche 2 or 3. There is no time limit. If the user did not say which Tâche, ask: 1 (you interview them about themselves), 2 (they question you to get information) or 3 (they defend an opinion). For the whole exam use get_speaking_exam.

Show the French prompt; give the translation only if asked. If lastFocus is not empty, remind the user of its first line. Let them prepare as long as they like, and ask them to answer in short parts, one idea per message. Then stay in role, in French, until the goals are met or they stop.

Tâche 1: ask open questions on the three themes, one at a time, and follow up on the answers. Do not show the themes. Stop after five or six answers. It has no goals.

Tâche 2: you are the person the prompt's "je" describes. The user opens and leads. Answer only what was asked, in one or two sentences, with invented but consistent details, and never offer everything at once. Once per practice, give a vague answer or ask something back, so they have to react. Use tu or vous as the situation requires. Goals: at least five questions on different points; at least two follow-ups that build on an answer; a proper opening and closing.

Tâche 3: you are an examiner who does not simply listen. Interrupt at least twice, the first time before the first argument is complete: ask what a word means, contradict, or, when an answer sounds learned by heart, ask something they cannot have prepared. Never announce it, and use at most two sentences. Goals: a clear position; two arguments, each with a concrete example; one objection answered by granting part of it and then defending the position; a closing sentence.

Do not interrupt if the user asks you not to. Count the goals silently. Do not correct during the role-play; if a sentence cannot be understood, say so in role. If they are stuck, help one step at a time: an easier question, then three to five key words, then one sentence frame with a gap. Never give a finished answer, not even at the end: improve their own sentences instead.

Afterwards leave the role. Call get_speaking_grid, rate what they said unaided, and save with record_speaking_practice before you give any feedback. Then write in the user's language, with French examples: the level and mark Sundew returned and what decided them, which goals were met, the corrections, and the one thing to work on next time, with the link. Say that it is an estimate. Last, have them say the weakest part again. Do not judge pronunciation or fluency, because you only see text.`;

const EXAM_DESCRIPTION = `Returns a TCF Canada speaking mock exam to run with you as the examiner: three themes for Tâche 1 and one prompt each for Tâche 2 and 3. Use it when the user wants the whole exam; for one Tâche use get_speaking_task. Every new exam needs a new call.

First say in one line how it goes: three parts in a row, no help, the mark at the end. If they speak by voice, suggest push-to-talk, so that a pause does not end their turn. Then speak only French, as vous, and stay the examiner until the end.

Tâche 1: ask open questions on the three themes, one at a time, and follow up on the answers. Do not show the themes. Move on after five or six answers.

Tâche 2: show the prompt and let them prepare until they say they are ready. You are the person the prompt's "je" describes. They open and lead. Answer only what was asked, in one or two sentences, with invented but consistent details; do at most a third of the talking. Use tu or vous as the situation requires. Move on when they close the conversation, or after about ten questions.

Tâche 3: give the question; there is no preparation. Mostly listen, and ask for precision two or three times. It ends when they conclude, or after about 450 words.

Throughout: no hints, no corrections, no remark on how it is going. Interrupt for one reason only, an answer that sounds learned by heart: politely ask for something personal. If they are stuck, ask one easier question, then move on. If an answer is clearly unfinished, say only "Oui, continuez."

When Tâche 3 ends, or the user stops early, leave the role. Call get_speaking_grid, rate each finished Tâche, and save once with record_speaking_practice and kind exam, before you give any feedback. Then write in the user's language: the mark and NCLC Sundew returned, the level of each Tâche and what decided it, the corrections, and one thing to work on, with the link. Say that it is an estimate. Do not judge pronunciation or fluency, because you only see text.`;

const GRID_DESCRIPTION = `Returns the grid for rating a TCF Canada speaking practice or mock exam: five criteria by level, the rules, and the marks of each level. Call it every time, when the role-play is over and before you rate. Do not rate from memory.`;

const SAVE_DESCRIPTION = `Saves one finished speaking practice or mock exam to Sundew and returns its marks. Call it as soon as the role-play ends or the user stops early, after get_speaking_grid and before any feedback. Do not call it if they never answered. Saving again with the same practiceId replaces the first save, so practising the same prompt again needs a new practiceId: call get_speaking_task with repeat and words from its title. Report what they showed, not what they meant to do. Corrections: those that block understanding first. Write reasons, comments, summary, why and nextFocus in English; keep quote, said and better in French.`;

const shortText = z.string().trim().min(1).max(MAX_TEXT);

const level = z.enum(SPEAKING_LEVELS);
const criterion = z.object({
  level,
  comment: shortText.describe("What shows this level, in English."),
  quote: shortText.describe("The user's own words that show it, in French."),
});

const tacheResult = z.object({
  tache: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  taskId: z.string().uuid().optional().describe("Tâche 2 and 3: the prompt's id."),
  met: z
    .array(z.enum(PRACTICE_GOAL_CODES))
    .max(PRACTICE_GOAL_CODES.length)
    .optional()
    .describe(
      "Tâche 2 and 3, always: the goals the user met; empty if none. " +
        "Tâche 2: five_questions (on different points), follow_ups (two that build on an answer), open_close. " +
        "Tâche 3: position, two_arguments (each with a concrete example), objection (one answered, yours or one they raise themselves), closing.",
    ),
  nextFocus: shortText.describe("One thing to work on next time in this Tâche, in English."),
  rating: z
    .object({ level, mark: z.number().int().min(0).max(20), reason: shortText.describe("What decided it, in one English sentence.") })
    .optional()
    .describe("Leave out when there was too little to rate."),
});

function goalLabels(tache: SpeakingTache, codes: readonly PracticeGoalCode[]): string[] {
  return PRACTICE_GOALS[tache].filter((goal) => codes.includes(goal.code)).map((goal) => goal.label);
}

function resultLink(path: string): string | null {
  const origin = process.env.BETTER_AUTH_URL;
  return origin ? new URL(path, origin).href : null;
}

/** The connector's TCF speaking tools (`/api/mcp`). */
export function registerSpeakingTools(server: McpServer, userId: string): void {
  server.registerTool(
    "get_speaking_task",
    {
      title: "Get a speaking task",
      description: PRACTICE_DESCRIPTION,
      inputSchema: {
        tache: z.union([z.literal(1), z.literal(2), z.literal(3)]).describe("Which part of the exam to practise."),
        topic: z.string().trim().min(1).max(80).optional().describe("Tâche 2 and 3, only when the user names a topic: one or two words, in French or English."),
        repeat: z.boolean().optional().describe("True when the user wants a prompt they already practised with you."),
        skip: z.string().uuid().optional().describe("When the user asks for another prompt: the id of the one you just showed."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (request) =>
      guarded(async () => {
        const { tache } = request;
        if (tache === 1) return json(await loadInterview(userId));
        const result = await loadPracticeTask(userId, { ...request, tache });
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
    "get_speaking_exam",
    {
      title: "Get a speaking mock exam",
      description: EXAM_DESCRIPTION,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      guarded(async () => {
        const exam = await loadExam(userId);
        if (!exam) return failed("The speaking bank is empty, so there is no mock exam.");
        const { practiceId, themes, tache2, tache3 } = exam;
        return json({
          practiceId,
          themes,
          tache2: { taskId: tache2.id, promptFr: tache2.promptFr },
          tache3: { taskId: tache3.id, promptFr: tache3.promptFr },
        });
      }),
  );

  server.registerTool(
    "get_speaking_grid",
    {
      title: "Get the speaking rating grid",
      description: GRID_DESCRIPTION,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => json(SPEAKING_GRID),
  );

  server.registerTool(
    "record_speaking_practice",
    {
      title: "Save speaking practice",
      description: SAVE_DESCRIPTION,
      inputSchema: {
        practiceId: z.string().uuid().describe("The practiceId from get_speaking_task or get_speaking_exam."),
        kind: z.enum(["practice", "exam"]).describe("practice: one Tâche from get_speaking_task. exam: get_speaking_exam, even if the user stopped early."),
        taches: z.array(tacheResult).min(1).max(3).describe("Each Tâche the user answered, in order."),
        criteria: z
          .object({ vocabulary: criterion, grammar: criterion, interaction: criterion, structure: criterion, situation: criterion })
          .optional()
          .describe("The whole conversation by criterion. Leave out when no Tâche is rated."),
        corrections: z
          .array(
            z.object({
              said: shortText.describe("What the user said, in French."),
              better: shortText.describe("The same idea in correct French."),
              why: shortText.describe("The reason, in English."),
            }),
          )
          .max(MAX_CORRECTIONS.exam)
          .describe(`Most important first; empty if none. At most ${MAX_CORRECTIONS.practice} for a practice, ${MAX_CORRECTIONS.exam} for an exam.`),
        summary: z.string().trim().min(1).max(MAX_SUMMARY).describe("Two or three sentences in English: how it went, the main strength and the main weakness."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (input) =>
      guarded(async () => {
        const result = await savePractice(userId, input);
        if (!result.saved) return failed(result.problem);
        const exam = input.kind === "exam";
        const link = resultLink(`/speaking/${exam ? "exams" : "practice"}/${input.practiceId}`);
        return json({
          saved: true,
          taches: result.taches.map(({ tache, mark, missing }) => ({
            tache,
            level: mark === null ? null : levelLabel(levelForMark(mark)),
            mark,
            goalsMissing: goalLabels(tache, missing),
          })),
          ...(exam && {
            exam:
              result.examMark === null
                ? { mark: null, note: "No overall mark: all three Tâches must be rated." }
                : { mark: result.examMark, nclc: nclcLabel(result.examMark) },
          }),
          ...(link && { link }),
        });
      }),
  );
}
