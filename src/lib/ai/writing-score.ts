import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { getChatAI, MODELS, REASONING } from "./client";
import type { ExamReview } from "./feedback";
import { TACHE_RULES, type Tache } from "@/lib/tcf-writing/constants";

const SetScoreSchema = z.object({
  score: z.number().int().min(0).max(20),
  reason: z.string(),
});

/** One holistic TCF Canada Expression écrite score (0–20) for a whole mock exam set. */
export async function scoreWritingSet(
  tasks: Array<{ tache: Tache; prompt: string; text: string | null; review: ExamReview | null }>,
): Promise<{ score: number; reason: string }> {
  const body = tasks
    .map((task) => {
      const rules = TACHE_RULES[task.tache];
      const review = task.review
        ? Object.entries(task.review)
            .map(([criterion, { rating, comment }]) => `- ${criterion}: ${rating}/5 — ${comment}`)
            .join("\n")
        : "- (no review)";
      return `## Tâche ${task.tache} (${rules.kind}, ${rules.minWords}–${rules.maxWords} words)
Prompt:
${task.prompt}

Candidate's text:
${task.text ?? "(not answered)"}

Examiner notes:
${review}`;
    })
    .join("\n\n");

  const completion = await (await getChatAI("generate")).chat.completions.parse({
    model: MODELS.feedback,
    ...REASONING,
    messages: [
      {
        role: "system",
        content: `You are a TCF Canada Expression écrite examiner. Give one holistic score from 0 to 20 for the whole paper (three tasks), the way the official exam scores it: task completion, coherence, vocabulary and grammar across all three tasks. Each task is a third of the paper: a task not answered earns nothing, so with one task missing the score is at most 13, and with two missing at most 6. reason is one English sentence naming what most decided the score.`,
      },
      { role: "user", content: body },
    ],
    response_format: zodResponseFormat(SetScoreSchema, "set_score"),
    temperature: 0.2,
  });
  const result = completion.choices[0].message.parsed;
  if (!result) throw new Error("No result from set scoring");
  return result;
}
