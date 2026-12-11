import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Library } from "lucide-react";
import { getWritingTaskWithDocument, listRecentSubmissions } from "@/lib/actions/tasks";
import { getRecentFocusAreas, type TodayFocusArea } from "@/lib/actions/today";
import { requirePageUser } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";
import { HomeCard } from "../_components/home-card";
import { TaskCard } from "./_components/task-card";
import { WritingForm } from "./_components/writing-form";
import { FocusAreas } from "./_components/focus-areas";
import { QuickWriteButton } from "./_components/quick-write-button";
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
    const [recent, focusAreas] = await Promise.all([listRecentSubmissions(), getRecentFocusAreas()]);
    return <WritingHome guest={user.access === "guest"} recent={recent} focusAreas={focusAreas} />;
  }

  const data = await getWritingTaskWithDocument(taskId);
  if (!data) notFound();

  const { task, doc } = data;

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

      <div>
        <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
          Your Response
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

type RecentSubmission = { id: string; promptEn: string; submittedAt: Date };

/** Guests can't write new answers, so their sample feedback leads and writing is explained, not offered. */
function WritingHome({ guest, recent, focusAreas }: { guest: boolean; recent: RecentSubmission[]; focusAreas: TodayFocusArea[] }) {
  const date = new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" });

  const writeAndFocus = (
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
      <HomeCard
        title={<>Write your own <span className="font-medium text-subtle-foreground">·</span> Prompted practice</>}
        href="/library"
        actionLabel="Open Library"
        actionVariant="subtle"
      >
        <div className="grid flex-1 border-t border-border sm:grid-cols-[260px_1fr]">
          <div className="flex items-end bg-gradient-to-br from-level-a1 via-level-a2/75 to-level-b1 p-5 sm:p-6">
            <div className="w-full rounded-[18px] bg-surface p-5 shadow-card">
              <h3 className="text-lg font-bold">Quick write</h3>
              <p className="mb-3.5 mt-1 text-sm leading-snug text-muted-foreground">
                Start an instant short prompt built around your recent blind spots.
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

      <HomeCard
        title="Recent focus areas"
        href="/progress"
        actionLabel="Writing error archive"
        actionVariant="subtle"
      >
        <div className="flex flex-1 flex-col justify-between gap-4 px-6 pb-6 sm:px-7 sm:pb-7">
          <FocusAreas areas={focusAreas} />
          <Link
            href="/progress"
            className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-accent hover:underline"
          >
            Writing error archive
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </HomeCard>
    </div>
  );

  const history = recent.length > 0 && (
    <HomeCard
      title={guest ? "Sample feedback" : "Recent feedback"}
      subtitle={
        guest
          ? "Open a graded answer to see how every error is classified into your learner profile."
          : "Your latest graded pieces and line-by-line error breakdowns."
      }
      href="/progress"
      actionLabel="Open Progress"
      actionVariant="subtle"
    >
      <ul className="grid gap-3.5 px-6 pb-6 sm:px-7 sm:pb-7 md:grid-cols-2">
        {recent.map((sample) => (
          <li key={sample.id}>
            <Link
              href={`/practice/${sample.id}/feedback`}
              className="group flex h-full flex-col justify-between rounded-[18px] bg-surface-muted p-5 transition-colors hover:bg-surface-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                {sample.promptEn}
              </span>
              <span className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-medium">{date.format(sample.submittedAt)}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  View feedback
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
      <header>
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">Writing</h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          Expression écrite · Write in French and get feedback that classifies every error
        </p>
      </header>

      <div className="mt-9 space-y-6">
        {guest ? (
          <>
            {history}
            {writeAndFocus}
          </>
        ) : (
          <>
            {writeAndFocus}
            {history}
          </>
        )}
      </div>
    </div>
  );
}
