const LETTERS = ["A", "B", "C", "D"];

/**
 * Short prompt context for the card writer: the question and its options, plus the correct
 * letter only once the learner has answered. No passage or transcript.
 */
export function summarizeQuestion(q: { questionText: string; options: string[]; answer: number }, revealed: boolean): string {
  const options = q.options.map((o, i) => `${LETTERS[i] ?? i + 1}. ${o}`).join("\n");
  const key = revealed
    ? `Correct: ${LETTERS[q.answer] ?? q.answer + 1}`
    : "The learner has not answered yet: the card must not say or hint which option is right.";
  return `${q.questionText}\n${options}\n${key}`;
}
