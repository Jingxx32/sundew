"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { dismissNote, reviveNote } from "@/lib/actions/tcf-notebook";
import { NOTE_KIND_LABELS } from "@/lib/tcf/display";
import { NOTE_KINDS } from "@/lib/tcf/notebook/rules";
import { NOTE_TOPICS, topicsForKind } from "@/lib/tcf/notebook/topics";
import { skillFromLocator } from "@/lib/tcf/notebook/skill";
import type { NotebookListItem, NotebookSource } from "@/lib/tcf/notebook/queries";
import { userErrorMessage } from "@/lib/user-error";

/** A card as the page hands it over: `dueAt` crosses the server boundary as an ISO string and the page decides whether it is due. */
export type NotebookListCard = Omit<NotebookListItem, "dueAt"> & { dueAt: string; isDue: boolean };

type Status = "active" | "dismissed";

const SOURCES: Array<{ value: NotebookSource; label: string }> = [
  { value: "all", label: "All" },
  { value: "listening", label: "Listening" },
  { value: "reading", label: "Reading" },
  { value: "library", label: "Library" },
];

const dueFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function notebookHref(source: NotebookSource, status: Status) {
  const params = new URLSearchParams();
  if (source !== "all") params.set("source", source);
  if (status === "dismissed") params.set("status", "dismissed");
  const query = params.toString();
  return query ? `/notebook?${query}` : "/notebook";
}

function CardSource({ card }: { card: NotebookListCard }) {
  const skill = skillFromLocator(card.sourceLocator);
  if (card.sourceQuestionId && skill) {
    return (
      <Link href={`/tcf/drill?q=${card.sourceQuestionId}&skill=${skill}`} className="text-xs text-accent underline-offset-4 hover:underline">
        {card.sourceLocator}
      </Link>
    );
  }
  if (card.sourceDocumentId && card.documentTitle) {
    return (
      <Link href={`/documents/${card.sourceDocumentId}`} className="text-xs text-accent underline-offset-4 hover:underline">
        Library · {card.documentTitle}
      </Link>
    );
  }
  if (card.sourceDocumentId) return <span className="text-xs text-muted-foreground">Library</span>;
  return card.sourceLocator ? <span className="text-xs text-muted-foreground">{card.sourceLocator}</span> : null;
}

function CardRow({ card, status }: { card: NotebookListCard; status: Status }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const due = new Date(card.dueAt);
  // Vocabulary cards are scheduled through word review, so their own due date means nothing.
  const showDue = status === "active" && card.status === "active" && card.kind !== "vocabulary";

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
        <span className="text-[15px] font-semibold text-foreground">{card.point}</span>
        {card.status === "mastered" && <Chip variant="success">Mastered</Chip>}
        {showDue && (
          <span className="text-xs text-muted-foreground">
            {card.isDue ? "Due now" : `Due ${dueFormat.format(due)}`}
          </span>
        )}
        <CardSource card={card} />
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
        <span className="whitespace-pre-wrap text-sm text-foreground">{card.front}</span>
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

/** Kind, then topic in NOTE_TOPICS order with unlabelled cards last as "Other"; empty groups dropped. */
function groupCards(cards: NotebookListCard[]) {
  return NOTE_KINDS.map((kind) => {
    const ofKind = cards.filter((c) => c.kind === kind);
    const topics = [...topicsForKind(kind).map((t) => ({ key: t, label: NOTE_TOPICS[t].label })), { key: null, label: "Other" }]
      .map(({ key, label }) => ({ key: key ?? "other", label, cards: ofKind.filter((c) => c.topic === key) }))
      .filter((g) => g.cards.length > 0);
    return { kind, topics };
  }).filter((g) => g.topics.length > 0);
}

export function NotebookList({
  cards,
  source,
  status,
  sampleOnly,
}: {
  cards: NotebookListCard[];
  source: NotebookSource;
  status: Status;
  sampleOnly: boolean;
}) {
  const groups = groupCards(cards);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Card source" className="flex flex-wrap gap-2">
          {SOURCES.map(({ value, label }) => (
            <Button key={value} asChild variant={value === source ? "soft" : "ghost"} size="sm">
              <Link href={notebookHref(value, status)} aria-current={value === source ? "page" : undefined}>
                {label}
              </Link>
            </Button>
          ))}
        </nav>
        <nav aria-label="Card status" className="flex gap-2">
          {(["active", "dismissed"] as const).map((value) => (
            <Button key={value} asChild variant={value === status ? "soft" : "ghost"} size="sm">
              <Link href={notebookHref(source, value)} aria-current={value === status ? "page" : undefined}>
                {value === "active" ? "Active" : "Dismissed"}
              </Link>
            </Button>
          ))}
        </nav>
      </div>

      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 px-8 py-16 text-center">
          <p className="text-base text-foreground">
            {status === "dismissed"
              ? "No dismissed cards."
              : sampleOnly
                ? "No sample cards yet. Members add cards from the tutor and the dictionary."
                : "No notebook cards yet. Make one from a tutor answer, or add a word from the dictionary while you read."}
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {groups.map(({ kind, topics }) => (
            <section key={kind} aria-labelledby={`kind-${kind}`}>
              <h2 id={`kind-${kind}`} className="mb-4 text-lg font-semibold">
                {NOTE_KIND_LABELS[kind]}
              </h2>
              <div className="space-y-6">
                {topics.map((topic) => (
                  <div key={topic.key}>
                    <h3 className="mb-2 text-sm font-medium text-muted-foreground">
                      {topic.label} ({topic.cards.length})
                    </h3>
                    <ul className="space-y-3">
                      {topic.cards.map((card) => (
                        <li key={card.noteId}>
                          <CardRow card={card} status={status} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
