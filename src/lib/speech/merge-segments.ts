import type { TurnAssessment } from "@/lib/db/schema";

export type SegmentAssessment = { transcript: string } & TurnAssessment;

type ScoreKey = "accuracyScore" | "fluencyScore" | "completenessScore" | "pronunciationScore";

/**
 * Joins the segments of one continuous recognition into a single turn. Each segment's scores
 * count in proportion to its word count, so a one-word "Bonjour" does not weigh as much as a
 * full question.
 */
export function mergeSegments(segments: SegmentAssessment[]): SegmentAssessment | null {
  const spoken = segments.filter((segment) => segment.transcript.trim());
  if (spoken.length === 0) return null;
  const weights = spoken.map((segment) => Math.max(1, segment.words.length));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const average = (key: ScoreKey) =>
    Math.round((spoken.reduce((sum, segment, i) => sum + segment[key] * weights[i], 0) / total) * 10) / 10;
  return {
    transcript: spoken.map((segment) => segment.transcript.trim()).join(" "),
    accuracyScore: average("accuracyScore"),
    fluencyScore: average("fluencyScore"),
    completenessScore: average("completenessScore"),
    pronunciationScore: average("pronunciationScore"),
    words: spoken.flatMap((segment) => segment.words),
  };
}
