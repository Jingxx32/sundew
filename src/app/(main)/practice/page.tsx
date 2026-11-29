import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getWritingTaskWithDocument, listRecentSubmissions } from "@/lib/actions/tasks";
import { getRecentFocusAreas, type TodayFocusArea } from "@/lib/actions/today";
import { requirePageUser } from "@/lib/auth/session";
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
    <div className="max-w-2xl mx-auto px-10 py-10 space-y-8">
      <Link
        href={doc ? `/documents/${doc.id}` : "/library"}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        {doc ? doc.title : "Library"}
      </Link>

      <TaskCard task={task} doc={doc} />

      <div>
        <div className="text-[11px] uppercase tracking-wider text-accent font-medium mb-3">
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
  const write = (
    <section aria-labelledby="write-your-own" className={guest ? "mt-10 border-t border-border pt-6" : "mt-8"}>
      <h2 id="write-your-own" className="text-sm font-semibold">Write your own</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Prefer writing about something you read? Open a document in the{" "}
        <Link href="/library" className="text-accent hover:underline">Library</Link>{" "}
        and generate a task from it.
      </p>
      <div className="mt-3">
        <QuickWriteButton />
      </div>
    </section>
  );
  const history = recent.length > 0 && (
    <section aria-labelledby="recent-feedback" className="mt-10">
      <h2 id="recent-feedback" className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{guest ? "Sample feedback" : "Recent feedback"}</h2>
      <ul className="mt-3 space-y-3">
        {recent.map((sample) => (
          <li key={sample.id}>
            <Link
              href={`/practice/${sample.id}/feedback`}
              className="group block rounded-xl border border-border/80 bg-surface p-4 transition-colors hover:border-accent/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span className="line-clamp-2 text-sm font-medium group-hover:text-accent">{sample.promptEn}</span>
              <span className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                {date.format(sample.submittedAt)}
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  View feedback
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="mx-auto max-w-2xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-[38px] font-bold tracking-[-0.025em]">Writing</h1>
        <p className="text-sm text-muted-foreground">Write in French and get feedback that classifies every error.</p>
      </header>

      {guest ? <>{history}{write}</> : <>{write}{history}</>}

      <div className="mt-10 border-t border-border pt-6">
        <FocusAreas areas={focusAreas} />
        <Link href="/progress" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
          Writing error archive
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
