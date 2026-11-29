export type NotebookSkill = "listening" | "reading";

/** The skill a card's source locator names: CO-… is listening, CE-… is reading. */
export function skillFromLocator(locator: string | null): NotebookSkill | null {
  if (locator?.startsWith("CO-")) return "listening";
  if (locator?.startsWith("CE-")) return "reading";
  return null;
}
