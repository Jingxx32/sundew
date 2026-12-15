/**
 * Whether a handed-in mock exam can be scored, from its three submissions' feedback
 * statuses (null = the task was left empty, so it has no submission and no AI call).
 */
export function attemptReadyToScore(statuses: Array<string | null>): "wait" | "score" | "empty" | "failed" {
  if (statuses.includes("pending")) return "wait";
  if (statuses.includes("failed")) return "failed";
  if (statuses.every((status) => status === null)) return "empty";
  return "score";
}

/** AI calls to grade a hand-in: a review per answered task, then one set score; none when nothing was answered. */
export function examAiCalls(answered: number): number {
  return answered > 0 ? answered + 1 : 0;
}

/** Highest set score possible with `answered` of the three tasks done: an empty task earns nothing. */
export function scoreCap(answered: number): number {
  return Math.floor((20 * answered) / 3);
}
