import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, History, Library } from "lucide-react";
import { getWritingTaskWithDocument, listPastAnswers, listRecentSubmissions, listWritingTasks, type RecentSubmission } from "@/lib/actions/tasks";
import { getRecentFocusAreas, type TodayFocusArea } from "@/lib/actions/today";
import { requirePageUser } from "@/lib/auth/session";
import { getWritingHome } from "@/lib/actions/tcf-writing";
import { canUse } from "@/lib/access/features";
import { guestTcfSampleEnabled, tcfAccessFor } from "@/lib/access/tcf-scope";
import { frenchSpacing } from "@/lib/text";
import { Button } from "@/components/ui/button";
import { HomeCard } from "../_components/home-card";
import { TaskCard } from "./_components/task-card";
import { WritingForm } from "./_components/writing-form";
import { FocusAreas } from "./_components/focus-areas";
import { PastAnswers, answerFacts, feedbackLabel } from "./_components/past-answers";
import { QuickWriteButton } from "./_components/quick-write-button";
import { TaskPracticeCard } from "./_components/task-practice-card";
import { WritingExamsCard } from "./_components/writing-exams-card";
import { WriteYourOwnStrip } from "./_components/write-your-own-strip";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Writing" };

export default async function PracticePage({
  searchParams,
}: {
  searchParams: Promise<{ taskId?: string }>;
}) {
  const { taskId } = await searchParams;

  if (!taskId) {
    const user = await requirePageUser();
    const guest = canUse(user.access, "ai") !== true;
    // A guest's own saved essays have no feedback; keep them apart from the graded samples.
    // TCF writing cards need the TCF practice scope; a guest with the free sets closed sees none.
    const tcf = tcfAccessFor(user.access, guestTcfSampleEnabled()) !== "none";
    const [recent, focusAreas, tasks, saved, exam] = await Promise.all([
      listRecentSubmissions(4, guest ? { graded: true } : {}),
      getRecentFocusAreas(),
      guest ? listWritingTasks() : Promise.resolve([]),
      guest ? listRecentSubmissions(4, { graded: false }) : Promise.resolve([]),
      tcf ? getWritingHome() : Promise.resolve(null),
    ]);
    return <WritingHome guest={guest} recent={recent} focusAreas={focusAreas} tasks={tasks} saved={saved} exam={exam} />;
  }

  const data = await getWritingTaskWithDocument(taskId);
  if (!data) notFound();

  const { task, doc } = data;
  const pastAnswers = await listPastAnswers({ taskId: task.id });

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-5 py-8 sm:px-10 sm:py-10">
      <Link
        href={doc ? `/documents/${doc.id}` : "/library"}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {doc ? doc.title : "Library"}
      </Link>

      <TaskCard task={task} doc={doc} />

      <PastAnswers answers={pastAnswers} />

      <div>
        <div className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-accent">
          Your response
        </div>
        <WritingForm
          taskId={task.id}
          minWordCount={task.minWordCount}
          maxWordCount={task.maxWordCount}
        />
      </div>
    </div>
  );
}

type SampleTask = { id: string; promptEn: string; minWordCount: number; maxWordCount: number };
type ExamHome = Awaited<ReturnType<typeof getWritingHome>>;

/** Guests lead with sample feedback, then write on the sample tasks; AI feedback stays with members. */
function WritingHome({
  guest,
  recent,
  focusAreas,
  tasks,
  saved,
  exam,
}: {
  guest: boolean;
  recent: RecentSubmission[];
  focusAreas: TodayFocusArea[];
  tasks: SampleTask[];
  saved: RecentSubmission[];
  exam: ExamHome | null;
}) {
  const writeYourOwn = (
    <HomeCard
      title={<>Write your own <span className="font-medium text-subtle-foreground">·</span> Prompted practice</>}
    >
      <div className="grid flex-1 border-t border-border sm:grid-cols-[260px_1fr]">
        <div className="flex items-end bg-gradient-to-br from-level-a1 via-level-a2/75 to-level-b1 p-5 sm:p-6">
          <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
            <h3 className="text-lg font-bold">Quick write</h3>
            <p className="mb-3.5 mt-1 text-sm leading-snug text-muted-foreground">
              An instant short prompt built around your recent blind spots. No document needed.
            </p>
            <QuickWriteButton />
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 border-t border-border bg-surface p-6 sm:border-l sm:border-t-0 sm:p-7">
          <div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Library className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-bold tracking-[-0.015em]">Write from your reading</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">
              Prefer writing about something you read? Open a document in the Library and generate a tailored task anchored to it.
            </p>
          </div>
          <Button asChild variant="soft" className="self-start">
            <Link href="/library">
              Open Library
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </HomeCard>
  );

  const focus = (
    <HomeCard
      title="Recent focus areas"
      href="/progress"
      actionLabel="Writing error archive"
    >
      <div className="flex flex-1 flex-col px-6 pb-6 sm:px-7 sm:pb-7">
        <FocusAreas areas={focusAreas} />
      </div>
    </HomeCard>
  );

  const history = recent.length > 0 && (
    <HomeCard
      title={guest ? "Sample feedback" : "Recent feedback"}
      subtitle={
        guest
          ? "Open a graded answer to see how every error is classified into your learner profile."
          : "Your latest graded pieces and line-by-line error breakdowns."
      }
      href="/practice/history"
      actionLabel="Open writing history"
    >
      {/* Two tiles a row only when the card itself is wide: it also sits in a half-width pair. */}
      <div className="@container px-6 pb-6 sm:px-7 sm:pb-7">
        <ul className="grid gap-3.5 @xl:grid-cols-2">
          {recent.map((sample) => (
          <li key={sample.id}>
            <Link
              href={`/practice/${sample.id}/feedback`}
              className="group flex h-full flex-col justify-between rounded-[18px] bg-surface-muted p-5 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span lang={sample.tache ? "fr" : undefined} className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                {frenchSpacing(sample.prompt)}
              </span>
              <span className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="font-medium tabular-nums">
                  {sample.tache && `Tâche ${sample.tache} · `}
                  {answerFacts(sample)}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-accent">
                  {feedbackLabel(sample.feedbackStatus)}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </span>
            </Link>
          </li>
        ))}
        </ul>
      </div>
    </HomeCard>
  );

  const savedWriting = saved.length > 0 && (
    <HomeCard
      title="Your saved writing"
      subtitle="Saved in this guest workspace. AI feedback is for members."
    >
      <ul className="grid gap-3.5 px-6 pb-6 sm:px-7 sm:pb-7 md:grid-cols-2">
        {saved.map((piece) => (
          <li key={piece.id}>
            <Link
              href={`/practice/${piece.id}/feedback`}
              className="group flex h-full flex-col justify-between rounded-[18px] bg-surface-muted p-5 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span lang={piece.tache ? "fr" : undefined} className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                {frenchSpacing(piece.prompt)}
              </span>
              <span className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="font-medium tabular-nums">
                  {piece.tache && `Tâche ${piece.tache} · `}
                  {answerFacts(piece)}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-accent">
                  View writing
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeCard>
  );

  const sampleTasks = guest && tasks.length > 0 && (
    <HomeCard
      title="Sample tasks"
      subtitle="Write on a task from the sample workspace. Your answer is saved; AI feedback is for members."
      href="/library"
      actionLabel="Open Library"
    >
      <ul className="grid gap-3.5 px-6 pb-6 sm:px-7 sm:pb-7 md:grid-cols-2">
        {tasks.map((task) => (
          <li key={task.id}>
            <Link
              href={`/practice?taskId=${task.id}`}
              className="group flex h-full flex-col justify-between rounded-[18px] bg-surface-muted p-5 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                {task.promptEn}
              </span>
              <span className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-medium">{task.minWordCount}–{task.maxWordCount} words</span>
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  Write
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeCard>
  );

  return (
    <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Writing</h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            {exam
              ? `Expression écrite · ${exam.setsTotal} exam sets · ${exam.taches.reduce((sum, t) => sum + t.total, 0)} tasks, with feedback that classifies every error`
              : "Expression écrite · Write in French and get feedback that classifies every error"}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/practice/history">
            <History className="h-4 w-4" aria-hidden="true" />
            History
          </Link>
        </Button>
      </header>

      <div className="mt-9 space-y-5">
        {exam ? (
          <>
            <TaskPracticeCard taches={exam.taches} quickStart={exam.quickStart} hasHistory={exam.taches.some((t) => t.done > 0)} />
            <div className="grid gap-5 lg:grid-cols-2">
              <WritingExamsCard
                setsTotal={exam.setsTotal}
                setsCompleted={exam.setsCompleted}
                newestMonth={exam.newestMonth}
                lastResult={exam.lastResult}
              />
              {focus}
            </div>
            {history}
            {sampleTasks}
            {savedWriting}
            <WriteYourOwnStrip />
          </>
        ) : (
          <>
            {guest && history}
            {sampleTasks}
            {savedWriting}
            {writeYourOwn}
            {!guest && history ? (
              <div className="grid gap-5 lg:grid-cols-2">
                {history}
                {focus}
              </div>
            ) : (
              focus
            )}
          </>
        )}
      </div>
    </div>
  );
}
