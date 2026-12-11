import { Check, Languages, NotebookPen, PenLine, Sprout, type LucideIcon } from "lucide-react";
import type { WeekRecord } from "@/lib/actions/today";
import { cn } from "@/lib/utils";
import { HomeCard } from "../../_components/home-card";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const COLUMNS = ["", "md:grid-cols-1", "", "lg:grid-cols-3", "xl:grid-cols-4"];

function Tile({
  icon: Icon,
  title,
  count,
  tone = "default",
  children,
}: {
  icon: LucideIcon;
  title: string;
  count?: number;
  tone?: "default" | "success";
  children: React.ReactNode;
}) {
  const isSuccess = tone === "success";
  return (
    <div
      className={cn(
        "flex flex-col rounded-[18px] px-5 py-5",
        isSuccess ? "bg-success-soft ring-1 ring-inset ring-success/15" : "bg-surface-muted",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2.5 text-[15px] font-bold tracking-[-0.01em]">
          <span
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
              isSuccess ? "bg-surface/85 text-success" : "bg-surface text-accent shadow-2xs",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          {title}
        </h3>
        {count !== undefined && (
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
              isSuccess ? "bg-surface/85 text-success" : "bg-surface text-muted-foreground",
            )}
          >
            {count}
          </span>
        )}
      </div>
      <div className="mt-3.5">{children}</div>
    </div>
  );
}

function dayLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** This week as a learning record: what was met and fixed, not scores. Empty tiles are left out. */
export function WeekRecordCard({ week }: { week: WeekRecord }) {
  const { words, notes, gotIt, wrote, spoke } = week;
  const gotItTotal = gotIt.words.count + gotIt.notes + gotIt.questions;
  const tiles: React.ReactNode[] = [];

  if (words.count > 0) {
    tiles.push(
      <Tile key="words" icon={Languages} title="New words" count={words.count}>
        <div className="flex flex-wrap gap-1.5">
          {words.items.map((word) => (
            <span
              key={word.lemma}
              className="inline-flex items-baseline gap-1.5 rounded-full border border-border/80 bg-surface px-3 py-1 text-sm"
            >
              <span className="font-semibold text-foreground">{word.lemma}</span>
              {word.gloss && <span className="text-[13px] text-muted-foreground">{word.gloss}</span>}
            </span>
          ))}
          {words.count > words.items.length && (
            <span className="inline-flex items-center px-1.5 py-1 text-[13px] font-medium text-muted-foreground">
              +{words.count - words.items.length} more
            </span>
          )}
        </div>
      </Tile>,
    );
  }
  if (notes.count > 0) {
    tiles.push(
      <Tile key="notes" icon={NotebookPen} title="Notes you took" count={notes.count}>
        <ul className="space-y-2.5 text-[14.5px] leading-snug">
          {notes.items.map((note) => (
            <li key={note.id} className="line-clamp-2">
              <span className="mr-1.5 inline-block rounded-md border border-border/70 bg-surface px-1.5 py-0.5 align-baseline text-[11px] font-semibold text-muted-foreground">
                {note.topic}
              </span>
              <span>{note.point}</span>
            </li>
          ))}
          {notes.count > notes.items.length && (
            <li className="text-[13px] font-medium text-muted-foreground">+{notes.count - notes.items.length} more</li>
          )}
        </ul>
      </Tile>,
    );
  }
  if (gotItTotal > 0) {
    tiles.push(
      <Tile key="got-it" icon={Sprout} title="Now you've got it" count={gotItTotal} tone="success">
        <ul className="space-y-2 text-[14.5px] leading-snug">
          {gotIt.words.count > 0 && (
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{plural(gotIt.words.count, "word")}</strong> in long-term memory
                {gotIt.words.lemmas.length > 0 && (
                  <span className="text-muted-foreground">
                    : {gotIt.words.lemmas.join(", ")}
                    {gotIt.words.count > gotIt.words.lemmas.length ? "…" : ""}
                  </span>
                )}
              </span>
            </li>
          )}
          {gotIt.notes > 0 && (
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{plural(gotIt.notes, "notebook card")}</strong> mastered
              </span>
            </li>
          )}
          {gotIt.questions > 0 && (
            <li className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{plural(gotIt.questions, "TCF question")}</strong> you once missed, now right
              </span>
            </li>
          )}
        </ul>
      </Tile>,
    );
  }
  if (wrote.pieces > 0 || spoke.sessions > 0) {
    tiles.push(
      <Tile key="output" icon={PenLine} title="Wrote and spoke">
        <ul className="space-y-2 text-[14.5px] leading-snug">
          {wrote.pieces > 0 && (
            <li className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{plural(wrote.pieces, "piece")}</strong>
                {wrote.topError && (
                  <span className="text-muted-foreground">
                    {" "}— {wrote.topError.label.toLowerCase()} came up {wrote.topError.count === 1 ? "once" : `${wrote.topError.count} times`}
                  </span>
                )}
              </span>
            </li>
          )}
          {spoke.sessions > 0 && (
            <li className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{plural(spoke.sessions, "speaking session")}</strong>
              </span>
            </li>
          )}
        </ul>
      </Tile>,
    );
  }

  const range = `${dayLabel(week.fromKey)} – ${dayLabel(week.toKey)}`;
  return (
    <HomeCard
      title={<>This week <span className="font-medium text-subtle-foreground">·</span> <span className="font-medium text-muted-foreground">what you learned</span></>}
      subtitle={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span>
            {range}
            {week.daysPractised > 0 && ` · practised on ${plural(week.daysPractised, "day")}`}
          </span>
          {week.daysPractised > 0 && (
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1.5 w-3 rounded-full",
                    i < week.daysPractised ? "bg-accent" : "bg-border",
                  )}
                />
              ))}
            </span>
          )}
        </div>
      }
      href="/notebook"
      actionLabel="Open notebook"
      actionVariant="subtle"
    >
      <div className="px-6 pb-6 sm:px-7 sm:pb-7">
        {tiles.length > 0 ? (
          <div className={cn("grid gap-3.5 md:grid-cols-2", COLUMNS[tiles.length])}>{tiles}</div>
        ) : (
          <p className="rounded-[18px] bg-surface-muted px-5 py-5 text-[15px] text-muted-foreground">
            Words you look up, notes you save and mistakes you fix this week will collect here.
          </p>
        )}
      </div>
    </HomeCard>
  );
}
