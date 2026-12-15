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
