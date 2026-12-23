import type { WritingTaskText } from "@/lib/actions/tcf-writing";
import { TACHE3_INSTRUCTION } from "@/lib/tcf-writing/constants";
import { cn } from "@/lib/utils";
import { frenchSpacing } from "@/lib/text";

function Translation({ children }: { children: React.ReactNode }) {
  return (
    <div lang="en" data-dict-source="none" className="rounded-[14px] bg-surface-muted px-5 py-4">
      <p className="text-xs font-semibold text-muted-foreground">Translation</p>
      <div className="mt-1.5 space-y-2 text-[15px] leading-relaxed text-foreground">{children}</div>
    </div>
  );
}

/** A TCF writing task as the exam shows it; Tâche 3 puts its two documents side by side. */
export function WritingPrompt({ task, showTranslation }: { task: WritingTaskText; showTranslation: boolean }) {
  const en = showTranslation ? task.translationEn : null;

  if (task.tache !== 3) {
    return (
      <div className="space-y-4">
        <article data-dict-source="none" className="reading-prose whitespace-pre-wrap">
          {task.promptFr && frenchSpacing(task.promptFr)}
        </article>
        {en?.prompt && (
          <Translation>
            <p className="whitespace-pre-wrap">{en.prompt}</p>
          </Translation>
        )}
      </div>
    );
  }

  const docs = [
    { label: "Document 1", fr: task.document1, en: en?.document1 },
    { label: "Document 2", fr: task.document2, en: en?.document2 },
  ];
  return (
    <div className="space-y-4">
      <div data-dict-source="none" className="space-y-2">
        {task.title && <h2 className="text-xl font-bold tracking-[-0.015em]">{frenchSpacing(task.title)}</h2>}
        {/* The source's own French instruction when it has one, else the standard one. */}
        {task.promptFr ? (
          <p className="reading-prose whitespace-pre-wrap">{frenchSpacing(task.promptFr)}</p>
        ) : (
          <p className="text-[15px] text-muted-foreground">{TACHE3_INSTRUCTION}</p>
        )}
      </div>
      {en?.title && (
        <Translation>
          <p>{en.title}</p>
        </Translation>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {docs.map((doc) => (
          <div key={doc.label} className="space-y-3">
            <div data-dict-source="none" className="rounded-[18px] border border-border bg-surface p-5">
              <p className="text-xs font-semibold text-accent">{doc.label}</p>
              <article className={cn("reading-prose mt-2 whitespace-pre-wrap text-[17px]")}>{doc.fr && frenchSpacing(doc.fr)}</article>
            </div>
            {doc.en && (
              <Translation>
                <p className="whitespace-pre-wrap">{doc.en}</p>
              </Translation>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
