import Link from "next/link";
import type { Metadata } from "next";
import { getWritingTask, listWritingBank } from "@/lib/actions/tcf-writing";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { isTache } from "@/lib/tcf-writing/constants";
import { WritingBankRunner } from "../../_components/writing-bank-runner";

export const metadata: Metadata = { title: "TCF writing tasks" };

/** One Tâche's past tasks, newest first, opening on the first not done. */
export default async function WritingBankPage({
  searchParams,
}: {
  searchParams: Promise<{ tache?: string; q?: string }>;
}) {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  const { tache: tacheParam, q } = await searchParams;
  const parsed = Number(tacheParam);
  const tache = isTache(parsed) ? parsed : 1;

  const tasks = await listWritingBank(tache);
  if (tasks.length === 0) {
    return (
      <div className="mx-auto max-w-3xl rounded-[24px] border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
        <p className="text-xl text-foreground">No tasks for Tâche {tache}.</p>
        <p className="mt-2 text-base text-muted-foreground">
          Choose another task type on the{" "}
          <Link href="/practice" className="text-accent underline-offset-2 hover:underline">
            Writing
          </Link>{" "}
          page.
        </p>
      </div>
    );
  }

  const linked = q ? tasks.findIndex((task) => task.id === q) : -1;
  // A link to a task that is unknown, of another Tâche or out of scope says so, never opens another task.
  if (q && linked < 0) {
    return (
      <div className="mx-auto max-w-3xl rounded-[24px] border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
        <p className="text-xl text-foreground">This task was not found.</p>
        <p className="mt-2 text-base text-muted-foreground">
          Open{" "}
          <Link href={`/tcf/writing/bank?tache=${tache}`} className="text-accent underline-offset-2 hover:underline">
            Tâche {tache}
          </Link>{" "}
          to pick another one.
        </p>
      </div>
    );
  }
  const firstNotDone = tasks.findIndex((task) => !task.done);
  const currentIndex = linked >= 0 ? linked : Math.max(0, firstNotDone);
  const task = await getWritingTask(tasks[currentIndex].id);
  if (!task) return null;

  return (
    <WritingBankRunner
      tache={tache}
      tasks={tasks.map(({ id, done }) => ({ id, done }))}
      currentIndex={currentIndex}
      task={task}
    />
  );
}
