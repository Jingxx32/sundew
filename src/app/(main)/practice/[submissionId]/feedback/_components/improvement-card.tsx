import type { FeedbackResult } from "@/lib/ai/feedback";

type ImprovementItem = FeedbackResult["improvements"][number];

type Props = {
  improvement: ImprovementItem;
  index: number;
};

export function ImprovementCard({ improvement, index }: Props) {
  return (
    <div className="bg-surface-muted rounded-xl p-4 space-y-3">
      <div className="text-xs font-semibold text-muted-foreground">
        Style tip {index + 1}
      </div>

      <div className="space-y-0.5">
        <div className="text-xs font-medium text-muted-foreground">
          Original
        </div>
        <p className="text-sm text-muted-foreground">{improvement.original}</p>
      </div>

      <div className="space-y-0.5">
        <div className="text-xs font-medium text-muted-foreground">
          Suggestion
        </div>
        <p className="text-sm font-medium text-foreground">{improvement.suggestion}</p>
      </div>

      <p className="text-sm text-foreground leading-relaxed">{improvement.explanation_en}</p>
    </div>
  );
}
