import Link from "next/link";
import type { Metadata } from "next";
import { listPastAnswers } from "@/lib/actions/tasks";
import { getWritingTask, listWritingBank, listWritingScenarios, type WritingScenario } from "@/lib/actions/tcf-writing";
import { tcfPracticePageGate } from "@/lib/access/tcf-page-gate";
import { SCENARIO_CATEGORIES, SCENARIO_TAGS, isTache, scenarioCategory, type Tache } from "@/lib/tcf-writing/constants";
import { WritingBankRunner } from "../../_components/writing-bank-runner";
import { bankHref, type BankFilter } from "@/lib/tcf-writing/bank-href";
import type { BankCategories } from "../../_components/writing-bank-sidebar";

export const metadata: Metadata = { title: "TCF writing tasks" };

function categoriesOf(
  tache: Tache,
  scenarios: WritingScenario[],
  untagged: number,
  totalTasks: number,
  category: string | undefined,
): BankCategories {
  // Categories and tags with nothing in scope (most of them, for guests) are left out.
  const categories = SCENARIO_CATEGORIES[tache]
    .map((c) => {
      const own = scenarios.filter((s) => s.category === c.code);
      return { ...c, total: own.length, done: own.filter((s) => s.done).length };
    })
    .filter((c) => c.total > 0);
  const inCategory = scenarios.filter((s) => s.category === category);
  const tags = SCENARIO_TAGS[tache]
    .map((t) => ({ ...t, total: inCategory.filter((s) => s.tag === t.code).length }))
    .filter((t) => t.total > 0);
  return { categories, tags, totalTasks, untagged };
}

function NotFound({ tache, filter }: { tache: Tache; filter: BankFilter }) {
  return (
    <div className="mx-auto max-w-3xl rounded-[24px] border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
      <p className="text-xl text-foreground">This task was not found.</p>
      <p className="mt-2 text-base text-muted-foreground">
        Open{" "}
        <Link href={bankHref(tache, filter)} className="text-accent underline-offset-2 hover:underline">
          Tâche {tache}
        </Link>{" "}
        to pick another one.
      </p>
    </div>
  );
}

/**
 * One Tâche's past tasks, newest first, opening on the first not done. With `cat` (and
 * `tag`), one category's scenarios instead, most often seen first.
 */
export default async function WritingBankPage({
  searchParams,
}: {
  searchParams: Promise<{ tache?: string; q?: string; cat?: string; tag?: string }>;
}) {
  const { locked } = await tcfPracticePageGate();
  if (locked) return locked;
  const { tache: tacheParam, q, cat: catParam, tag: tagParam } = await searchParams;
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

  const { scenarios, untagged } = await listWritingScenarios(tache);
  // An unknown or empty category falls back to all tasks; an unknown tag to the whole category.
  const category = scenarioCategory(tache, catParam)?.code;
  const inCategory = scenarios.filter((s) => s.category === category);
  const filter: BankFilter = inCategory.length
    ? { category: category!, tag: inCategory.some((s) => s.tag === tagParam) ? tagParam : undefined }
    : null;
  const categories = scenarios.length ? categoriesOf(tache, scenarios, untagged, tasks.length, filter?.category) : null;

  if (filter) {
    const list = inCategory.filter((s) => !filter.tag || s.tag === filter.tag);
    const linked = q ? list.findIndex((s) => s.tasks.some((t) => t.id === q)) : -1;
    if (q && linked < 0) return <NotFound tache={tache} filter={filter} />;
    const currentIndex = linked >= 0 ? linked : Math.max(0, list.findIndex((s) => !s.done));
    const scenario = list[currentIndex];
    const task = await getWritingTask(linked >= 0 ? q! : scenario.tasks[0].id);
    if (!task) return null;
    return (
      <WritingBankRunner
        tache={tache}
        items={list.map((s) => ({ id: s.tasks[0].id, done: s.done, title: s.title }))}
        currentIndex={currentIndex}
        task={task}
        pastAnswers={await listPastAnswers({ tcfTaskId: task.id })}
        filter={filter}
        categories={categories}
        scenario={scenario}
      />
    );
  }

  const linked = q ? tasks.findIndex((task) => task.id === q) : -1;
  // A link to a task that is unknown, of another Tâche or out of scope says so, never opens another task.
  if (q && linked < 0) return <NotFound tache={tache} filter={null} />;
  const firstNotDone = tasks.findIndex((task) => !task.done);
  const currentIndex = linked >= 0 ? linked : Math.max(0, firstNotDone);
  const task = await getWritingTask(tasks[currentIndex].id);
  if (!task) return null;

  return (
    <WritingBankRunner
      tache={tache}
      items={tasks.map(({ id, done }) => ({ id, done }))}
      currentIndex={currentIndex}
      task={task}
      pastAnswers={await listPastAnswers({ tcfTaskId: task.id })}
      filter={null}
      categories={categories}
      scenario={null}
    />
  );
}
