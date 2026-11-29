"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { dismissNote, reviveNote } from "@/lib/actions/tcf-notebook";
import { NOTE_KIND_LABELS } from "@/lib/tcf/display";
import { skillFromLocator } from "@/lib/tcf/notebook/skill";
import type { NotebookListItem } from "@/lib/tcf/notebook/queries";
import { userErrorMessage } from "@/lib/user-error";

/** A card as the page hands it over: `dueAt` crosses the server boundary as an ISO string and the page decides whether it is due. */
export type NotebookListCard = Omit<NotebookListItem, "dueAt"> & { dueAt: string; isDue: boolean };

const dueFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function CardRow({ card, status, skill }: { card: NotebookListCard; status: "active" | "dismissed"; skill: "listening" | "reading" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const due = new Date(card.dueAt);

  function toggleStatus() {
    setError(null);
    startTransition(async () => {
      try {
        await (status === "active" ? dismissNote(card.noteId) : reviveNote(card.noteId));
        router.refresh();
      } catch (err) {
        setError(userErrorMessage(err, "Could not update the card."));
      }
    });
  }

  return (
    <Card className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Chip variant="accent">{NOTE_KIND_LABELS[card.kind]}</Chip>
        <span className="text-xs text-muted-foreground">Box {card.box}</span>
        {status === "active" && (
          <span className="text-xs text-muted-foreground">
            {card.isDue ? "Due now" : `Due ${dueFormat.format(due)}`}
          </span>
        )}
        {card.sourceQuestionId ? (
          <Link
            href={`/tcf/drill?q=${card.sourceQuestionId}&skill=${skillFromLocator(card.sourceLocator) ?? skill}`}
            className="text-xs text-accent underline-offset-4 hover:underline"
          >
            {card.sourceLocator ?? "Source question"}
          </Link>
        ) : (
          card.sourceLocator && <span className="text-xs text-muted-foreground">{card.sourceLocator}</span>
        )}
        <Button variant="outline" size="sm" className="ml-auto" onClick={toggleStatus} disabled={pending}>
          {status === "active" ? "Dismiss" : "Restore"}
        </Button>
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-3 block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <span className="whitespace-pre-wrap text-[15px] font-medium text-foreground">{card.front}</span>
        {!open && <span className="mt-1 block text-xs text-muted-foreground">Show answer</span>}
      </button>
      {open && (
        <p className="mt-2 whitespace-pre-wrap rounded-lg border border-border/60 bg-surface-muted/60 px-4 py-3 text-sm text-foreground">
          {card.back}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}

export function NotebookList({
  cards,
  status,
  skill,
  sampleOnly,
}: {
  cards: NotebookListCard[];
  status: "active" | "dismissed";
  skill: "listening" | "reading";
  sampleOnly: boolean;
}) {
  const sorted = cards.filter((c) => !c.unsorted);
  const unsorted = cards.filter((c) => c.unsorted);

  return (
    <>
      <nav aria-label="Card status" className="mb-6 flex gap-2">
        {(["active", "dismissed"] as const).map((value) => (
          <Button key={value} asChild variant={value === status ? "soft" : "ghost"} size="sm">
            <Link
              href={value === "active" ? `/${skill}/notebook` : `/${skill}/notebook?status=dismissed`}
              aria-current={value === status ? "page" : undefined}
            >
              {value === "active" ? "Active" : "Dismissed"}
            </Link>
          </Button>
        ))}
      </nav>

      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
          <p className="text-base text-foreground">
            {status === "dismissed"
              ? "No dismissed cards."
              : sampleOnly
                ? "No sample cards yet. Members add cards from the tutor while they practise."
                : "No notebook cards yet. Add one from the tutor while you practise."}
          </p>
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {sorted.map((card) => (
              <li key={card.noteId}>
                <CardRow card={card} status={status} skill={skill} />
              </li>
            ))}
          </ul>
          {unsorted.length > 0 && (
            <section className={sorted.length > 0 ? "mt-10" : undefined} aria-labelledby="unsorted-heading">
              <h2 id="unsorted-heading" className="mb-3 text-lg font-semibold">
                Unsorted
              </h2>
              <ul className="space-y-3">
                {unsorted.map((card) => (
                  <li key={card.noteId}>
                    <CardRow card={card} status={status} skill={skill} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
