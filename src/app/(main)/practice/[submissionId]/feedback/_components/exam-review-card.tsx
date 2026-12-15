import { EXAM_CRITERIA, EXAM_CRITERION_LABELS, type ExamReview } from "@/lib/ai/feedback";

/** The examiner's four-criterion review of a TCF task, one comment per criterion. */
export function ExamReviewCard({ review }: { review: ExamReview }) {
  return (
    <div className="bg-surface rounded-2xl shadow-card p-6 space-y-4">
      <div className="text-xs font-semibold text-accent">Exam review</div>
      <dl className="space-y-3">
        {EXAM_CRITERIA.map((criterion) => (
          <div key={criterion}>
            <dt className="text-sm font-semibold text-foreground">{EXAM_CRITERION_LABELS[criterion]}</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{review[criterion].comment}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
