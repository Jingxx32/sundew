import "server-only";

import type { db } from "@/lib/db";
import { speakingPrompts } from "@/lib/db/schema";

export type BankPromptSource = {
  id: string;
  tache: number;
  promptFr: string;
  duplicateOfId: string | null;
  scenarioTitle: string | null;
};

/**
 * The `speaking_prompts` row that sessions on a bank prompt point at, made when first needed.
 * It keeps the wording that was opened and links the primary, so practice counts there.
 */
export async function upsertBankPrompt(executor: Pick<typeof db, "insert">, task: BankPromptSource): Promise<string> {
  const tcfSpeakingTaskId = task.duplicateOfId ?? task.id;
  const [prompt] = await executor
    .insert(speakingPrompts)
    .values({
      task: task.tache,
      prompt: task.promptFr,
      context: task.scenarioTitle,
      source: "opal",
      tcfSpeakingTaskId,
    })
    .onConflictDoUpdate({
      target: [speakingPrompts.task, speakingPrompts.prompt],
      set: { tcfSpeakingTaskId, ...(task.scenarioTitle ? { context: task.scenarioTitle } : {}) },
    })
    .returning({ id: speakingPrompts.id });
  return prompt.id;
}
