import type { TcfWritingTask } from "@/lib/db/schema";
import { TACHE3_INSTRUCTION } from "@/lib/tcf-writing/constants";

/** The TCF task the essay answers: its prompt, or for Tâche 3 the title and both documents. */
export function TcfTaskExcerpt({ task }: { task: TcfWritingTask }) {
  return (
    <div className="bg-surface rounded-2xl shadow-card p-6 space-y-3">
      <div className="text-xs font-semibold text-accent">Tâche {task.tache}</div>
      <article className="reading-prose space-y-3 text-sm">
        {task.tache === 3 ? (
          <>
            {task.title && <p className="font-semibold">{task.title}</p>}
            {task.promptFr ? (
              <p className="whitespace-pre-wrap">{task.promptFr}</p>
            ) : (
              <p className="text-muted-foreground">{TACHE3_INSTRUCTION}</p>
            )}
            <p className="whitespace-pre-wrap">
              <span className="font-semibold">Document 1 · </span>
              {task.document1}
            </p>
            <p className="whitespace-pre-wrap">
              <span className="font-semibold">Document 2 · </span>
              {task.document2}
            </p>
          </>
        ) : (
          <p className="whitespace-pre-wrap">{task.promptFr}</p>
        )}
      </article>
    </div>
  );
}
