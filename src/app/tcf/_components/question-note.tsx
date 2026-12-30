import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TcfQuestionNote } from "@/lib/actions/settings";

const TITLES: Record<TcfQuestionNote["kind"], string> = {
  answer: "Answer key to check",
  content: "Problem with this question",
  text: "Small text error",
  repeat: "Also in another level",
};

/**
 * A problem with a question, for its owner to settle. Shown before answering
 * too: the learner asked to see it while working through the question.
 */
export function QuestionNote({ note, answer }: { note: TcfQuestionNote | undefined; answer: number }) {
  if (!note) return null;
  const letter = (index: number) => String.fromCharCode(65 + index);
  // Nothing here puts the answer in doubt.
  const minor = note.kind === "text" || note.kind === "repeat";
  return (
    <aside
      aria-label={TITLES[note.kind]}
      className={cn("mt-5 rounded-[16px] border-2 px-4 py-4 sm:px-5", minor ? "border-warning bg-warning-soft" : "border-danger bg-danger-soft")}
    >
      <p className={cn("flex items-center gap-2 text-lg font-bold", minor ? "text-warning" : "text-danger")}>
        <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
        {TITLES[note.kind]}
      </p>
      {!minor && (
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-base text-foreground">
          <div className="flex items-baseline gap-2">
            <dt>Current answer</dt>
            <dd className="text-2xl font-extrabold">{letter(answer)}</dd>
          </div>
          {note.suggested !== undefined && (
            <div className="flex items-baseline gap-2">
              <dt>Probably correct</dt>
              <dd className="text-2xl font-extrabold text-danger">{letter(note.suggested)}</dd>
            </div>
          )}
        </dl>
      )}
      <p className="mt-2 text-base leading-relaxed text-foreground">{note.text}</p>
    </aside>
  );
}
