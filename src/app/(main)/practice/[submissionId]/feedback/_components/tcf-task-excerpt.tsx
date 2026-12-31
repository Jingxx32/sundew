import type { TcfWritingTask } from "@/lib/db/schema";
import { TACHE3_INSTRUCTION } from "@/lib/tcf-writing/constants";
import { frenchSpacing } from "@/lib/text";

/** The TCF task the essay answers: its prompt, or for Tâche 3 the title and both documents. */
export function TcfTaskExcerpt({ task }: { task: TcfWritingTask }) {
  if (task.tache !== 3) {
    return (
      <p lang="fr" className="reading-prose max-w-[75ch] whitespace-pre-wrap text-base leading-7">
        {frenchSpacing(task.promptFr)}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {task.title && <p lang="fr" className="text-base font-semibold">{frenchSpacing(task.title)}</p>}
      {task.promptFr ? (
        <p lang="fr" className="reading-prose max-w-[75ch] whitespace-pre-wrap text-base leading-7">{frenchSpacing(task.promptFr)}</p>
      ) : (
        <p className="text-sm text-muted-foreground">{TACHE3_INSTRUCTION}</p>
      )}
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
        {[task.document1, task.document2].map((text, i) => (
          <div key={i} className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">Document {i + 1}</p>
            <p lang="fr" className="reading-prose whitespace-pre-wrap text-base leading-7">{text && frenchSpacing(text)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
