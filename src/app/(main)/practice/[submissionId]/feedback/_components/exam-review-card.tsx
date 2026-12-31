import { EXAM_CRITERIA, EXAM_CRITERION_LABELS, type ExamReview } from "@/lib/ai/feedback";

/** The examiner's four-criterion review of a TCF task, one comment per criterion. */
export function ExamReviewCard({ review }: { review: ExamReview }) {
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-card">
      <h2 className="text-sm font-semibold">Exam review</h2>
      <dl className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {EXAM_CRITERIA.map((criterion) => (
          <div key={criterion}>
            <dt className="text-sm font-semibold text-foreground">{EXAM_CRITERION_LABELS[criterion]}</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{review[criterion].comment}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
