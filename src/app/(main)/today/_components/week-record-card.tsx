import { Languages, NotebookPen, PenLine, Sprout, type LucideIcon } from "lucide-react";
import type { WeekRecord } from "@/lib/actions/today";
import { cn } from "@/lib/utils";
import { HomeCard } from "../../_components/home-card";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const COLUMNS = ["", "md:grid-cols-1", "", "lg:grid-cols-3", "xl:grid-cols-4"];

function Tile({ icon: Icon, title, count, className, iconClassName, children }: { icon: LucideIcon; title: string; count?: number; className?: string; iconClassName?: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-[18px] bg-surface-muted px-[22px] py-5", className)}>
      <h3 className="flex items-center gap-2 font-semibold">
        <Icon className={cn("h-4 w-4 text-accent", iconClassName)} aria-hidden="true" />
        {title}
        {count !== undefined && <span className="font-normal text-subtle-foreground">· {count}</span>}
      </h3>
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
            <span key={word.lemma} className="rounded-full bg-surface px-3 py-1 text-sm">
              {word.lemma}
              {word.gloss && <span className="text-muted-foreground"> {word.gloss}</span>}
            </span>
          ))}
          {words.count > words.items.length && <span className="px-1 py-1 text-sm text-muted-foreground">+{words.count - words.items.length} more</span>}
        </div>
      </Tile>,
    );
  }
  if (notes.count > 0) {
    tiles.push(
      <Tile key="notes" icon={NotebookPen} title="Notes you took" count={notes.count}>
        <ul className="space-y-2 text-[15px] leading-snug">
          {notes.items.map((note) => (
            <li key={note.id} className="line-clamp-2"><span className="text-muted-foreground">{note.topic} ·</span> {note.point}</li>
          ))}
          {notes.count > notes.items.length && <li className="text-sm text-muted-foreground">+{notes.count - notes.items.length} more</li>}
        </ul>
      </Tile>,
    );
  }
  if (gotItTotal > 0) {
    tiles.push(
      <Tile key="got-it" icon={Sprout} title="Now you've got it" count={gotItTotal} className="bg-success-soft" iconClassName="text-success">
        <ul className="space-y-2 text-[15px] leading-snug">
          {gotIt.words.count > 0 && (
            <li>
              {plural(gotIt.words.count, "word")} in long-term memory
              {gotIt.words.lemmas.length > 0 && <span className="text-muted-foreground">: {gotIt.words.lemmas.join(", ")}{gotIt.words.count > gotIt.words.lemmas.length ? "…" : ""}</span>}
            </li>
          )}
          {gotIt.notes > 0 && <li>{plural(gotIt.notes, "notebook card")} mastered</li>}
          {gotIt.questions > 0 && <li>{plural(gotIt.questions, "TCF question")} you once missed, now right</li>}
        </ul>
      </Tile>,
    );
  }
  if (wrote.pieces > 0 || spoke.sessions > 0) {
    tiles.push(
      <Tile key="output" icon={PenLine} title="Wrote and spoke">
        <ul className="space-y-2 text-[15px] leading-snug">
          {wrote.pieces > 0 && (
            <li>
              {plural(wrote.pieces, "piece")}
              {wrote.topError && <span className="text-muted-foreground"> — {wrote.topError.label.toLowerCase()} came up {wrote.topError.count === 1 ? "once" : `${wrote.topError.count} times`}</span>}
            </li>
          )}
          {spoke.sessions > 0 && <li>{plural(spoke.sessions, "speaking session")}</li>}
        </ul>
      </Tile>,
    );
  }

  const range = `${dayLabel(week.fromKey)} – ${dayLabel(week.toKey)}`;
  return (
    <HomeCard
      title={<>This week <span className="font-medium text-subtle-foreground">·</span> <span className="font-medium text-muted-foreground">what you learned</span></>}
      href="/notebook"
      actionLabel="Open notebook"
    >
      <p className="-mt-3 px-7 pb-5 text-[15px] text-muted-foreground">
        {range}
        {week.daysPractised > 0 && ` · practised on ${plural(week.daysPractised, "day")}`}
      </p>
      <div className="px-7 pb-7">
        {tiles.length > 0 ? (
          <div className={cn("grid gap-3.5 md:grid-cols-2", COLUMNS[tiles.length])}>{tiles}</div>
        ) : (
          <p className="rounded-[18px] bg-surface-muted px-[22px] py-5 text-[15px] text-muted-foreground">
            Words you look up, notes you save and mistakes you fix this week will collect here.
          </p>
        )}
      </div>
    </HomeCard>
  );
}
