import { nclcForScore } from "../tcf-writing/nclc";

/**
 * How a speaking practice with Claude is rated: the levels and marks of the TCF Canada speaking
 * test, and the grid Claude rates with. The bands are FEI's; the grid is in our own words, and the
 * exam mark is our estimate, because FEI does not publish its formula. Pure: no database access.
 */

export const SPEAKING_LEVELS = ["below_A1", "A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type SpeakingLevel = (typeof SPEAKING_LEVELS)[number];

/** Marks out of 20. */
export const LEVEL_BANDS: Record<SpeakingLevel, readonly [lowest: number, highest: number]> = {
  below_A1: [0, 0],
  A1: [1, 1],
  A2: [2, 5],
  B1: [6, 9],
  B2: [10, 13],
  C1: [14, 17],
  C2: [18, 20],
};

export function levelForMark(mark: number): SpeakingLevel {
  const level = SPEAKING_LEVELS.find((name) => mark >= LEVEL_BANDS[name][0] && mark <= LEVEL_BANDS[name][1]);
  if (!level) throw new RangeError(`Mark must be an integer 0–20, got ${mark}`);
  return level;
}

export function levelLabel(level: SpeakingLevel): string {
  return level === "below_A1" ? "Below A1" : level;
}

/** The rounded average of the three Tâches; null unless all three were rated. */
export function examMark(ratings: readonly ({ mark: number } | null)[]): number | null {
  const marks = ratings.flatMap((rating) => (rating ? [rating.mark] : []));
  return marks.length === 3 ? Math.round(marks.reduce((sum, mark) => sum + mark, 0) / 3) : null;
}

export function nclcLabel(mark: number): string {
  const nclc = nclcForScore(mark);
  return nclc === null ? "Below NCLC 4" : `NCLC ${nclc}`;
}

export function markLabel(mark: number): string {
  return `${levelLabel(levelForMark(mark))} · ${mark}/20`;
}

export type CriterionCode = "vocabulary" | "grammar" | "interaction" | "structure" | "situation";

export const CRITERIA: readonly { code: CriterionCode; label: string }[] = [
  { code: "vocabulary", label: "Vocabulary" },
  { code: "grammar", label: "Grammar" },
  { code: "interaction", label: "Interaction" },
  { code: "structure", label: "Structure" },
  { code: "situation", label: "Situation" },
];

export type CriteriaReview = Record<CriterionCode, { level: SpeakingLevel; comment: string; quote: string }>;

function bandText([lowest, highest]: readonly [number, number]): string {
  return lowest === highest ? String(lowest) : `${lowest} to ${highest}`;
}

/** What `get_speaking_grid` returns. After a change here, run the rating check again (see the plan of 2026-12-31). */
export const SPEAKING_GRID: {
  criteria: Record<CriterionCode, Record<Exclude<SpeakingLevel, "below_A1">, string>>;
  rules: readonly string[];
  marks: Record<SpeakingLevel, string>;
} = {
  criteria: {
    vocabulary: {
      A1: "Single words and set phrases about themselves",
      A2: "Basic everyday words; simple needs get across, with many gaps",
      B1: "Enough for familiar topics, with detours; goes wrong when the idea gets complex",
      B2: "Varied enough to argue without much repetition; a few wrong choices that do not confuse",
      C1: "Wide and precise, with idioms; no visible search for words",
      C2: "Exact shades of meaning and natural idiom throughout",
    },
    grammar: {
      A1: "A few memorised patterns; most sentences are incomplete",
      A2: "Short simple sentences; the same basic errors return, but the meaning is usually clear",
      B1: "Common structures and past, present, future mostly right; errors appear as sentences grow",
      B2: "Good control of complex sentences; errors are occasional and often self-corrected",
      C1: "Complex structures used freely and almost always right",
      C2: "Full control, even in long spontaneous sentences",
    },
    interaction: {
      A1: "Answers simple questions when they are repeated or made easier",
      A2: "Asks and answers simple questions; the examiner keeps the talk going",
      B1: "Starts, keeps up and ends a simple exchange; questions follow a list more than the answers",
      B2: "Leads: builds on answers, reacts, clarifies, deals with an objection",
      C1: "Reacts at once and to the point; rephrases and steers with ease",
      C2: "Picks up what is implied and plays on it",
    },
    structure: {
      A1: "Words or phrases side by side",
      A2: "A list of points joined by et, mais, parce que",
      B1: "One clear line with simple links; points are stated more than developed",
      B2: "Arguments developed with reasons and examples, varied links, a conclusion",
      C1: "Detailed and well built; side points fit in; links hardly show",
      C2: "Effortless, shaped for the listener from start to finish",
    },
    situation: {
      A1: "Greets and thanks",
      A2: "Simple politeness; tu and vous sometimes mixed",
      B1: "The right tu or vous and a neutral tone; opens and closes politely",
      B2: "The tone suits the person and purpose throughout; tactful when asking or disagreeing",
      C1: "Adjusts the tone at will: softens, insists, jokes",
      C2: "Every shade of register, always natural",
    },
  },
  rules: [
    "Rate the whole conversation by the five criteria first, then each Tâche: the level most criteria show in it, not its best moment. One weak criterion lowers the mark, not the level.",
    "Count only what the user said unaided. Leave out anything said after a hint or a correction, text that sounds recited, and repeats.",
    "Every level needs a quote of the user's own words that shows it. Without one, take the level below.",
    'The text may come from speech recognition. Ignore spelling, punctuation, endings that cannot be heard (mange / mangent) and odd words that sound like the right one ("secours" for "ce cours").',
    "Do not judge pronunciation or fluency. Do not raise a mark to encourage.",
    "The mark lies inside the band of its level. In a band of four marks: the first when some criteria are still a level below, the second when all sit at the level, the third when one or two are above it, the fourth only when the next level would be almost as fair. In C2, give 18 unless every criterion is C2.",
    "Interaction in Tâche 1 and 3 is how the user handles your questions; in Tâche 2, how they lead. Without any question to handle, judge how they address the listener.",
    "Too little to rate: fewer than three questions in Tâche 2, or under about 60 words in Tâche 1 or 3. Save that Tâche without a rating. If no Tâche is rated, leave out the criteria.",
    "Tell the user no level or mark before record_speaking_practice has returned it.",
  ],
  marks: Object.fromEntries(SPEAKING_LEVELS.map((level) => [level, bandText(LEVEL_BANDS[level])])) as Record<SpeakingLevel, string>,
};
