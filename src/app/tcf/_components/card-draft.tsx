"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { addTutorCard, reviveNote } from "@/lib/actions/tcf-notebook";
import { BODY_MAX, FOCUS_MAX, NOTE_KINDS, type CardDraft as CardDraftData, type CardProposalItem } from "@/lib/tcf/tutor/schemas";
import type { TcfNoteKind } from "@/lib/db/schema";
import { userErrorMessage } from "@/lib/user-error";
import { NOTE_KIND_LABELS } from "@/lib/tcf/display";
import { NOTE_TOPICS, topicsForKind, type NoteTopic } from "@/lib/tcf/notebook/topics";
import { TcfMarkdown } from "./explanation-panel";

type Status = "draft" | "added" | "dismissed" | "revived";

/** What the learner asks a redone draft to be about. */
export type RedoChoice = { kind: TcfNoteKind | null; focus: string | null };

const BOX = "mt-3 rounded-lg border border-border/60 bg-surface-muted/60 px-4 py-3 text-sm";
const SELECT =
  "h-8 max-w-full rounded-[var(--radius-field)] border border-border bg-surface px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent/30";

export function CardDraft({
  messageId,
  proposal,
  heading,
  onAdded,
  onDismissed,
  onRedo,
}: {
  messageId: string;
  proposal: CardProposalItem;
  heading?: string;
  onAdded?: (point: string) => void;
  /** Called when the learner dismisses the draft or notice, so Add to notebook can come back. */
  onDismissed?: () => void;
  /** Drafts again with the learner's kind and focus. */
  onRedo?: (choice: RedoChoice) => Promise<CardProposalItem | null>;
}) {
  if (proposal.type === "duplicate") return <DuplicateNotice noteId={proposal.noteId} point={proposal.point} onDismissed={onDismissed} />;
  return <DraftEditor messageId={messageId} initial={proposal.draft} heading={heading} onAdded={onAdded} onDismissed={onDismissed} onRedo={onRedo} />;
}

function DraftEditor({
  messageId,
  initial,
  heading = "Add to notebook?",
  onAdded,
  onDismissed,
  onRedo,
}: {
  messageId: string;
  initial: CardDraftData;
  heading?: string;
  onAdded?: (point: string) => void;
  onDismissed?: () => void;
  onRedo?: (choice: RedoChoice) => Promise<CardProposalItem | null>;
}) {
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<Status>("draft");
  const [editing, setEditing] = useState(false);
  const [redoing, setRedoing] = useState(false);
  const [redoKind, setRedoKind] = useState<TcfNoteKind>(initial.kind);
  const [focus, setFocus] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  if (status === "dismissed") return null;
  if (status === "added") return <p className={BOX}>Added to notebook · {draft.point}</p>;

  async function add() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const { point } = await addTutorCard(messageId, draft);
      setDraft((d) => ({ ...d, point }));
      setStatus("added");
      onAdded?.(point);
    } catch (err) {
      setError(userErrorMessage(err, "Failed. Try again."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function redo() {
    if (inFlight.current || !onRedo) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await onRedo({ kind: redoKind, focus: focus.trim() || null });
      if (result?.type === "draft") {
        setDraft(result.draft);
        setRedoKind(result.draft.kind);
        setRedoing(false);
        setEditing(false);
      } else if (!result) {
        setError("Nothing about that in this exchange. Try another focus.");
      }
    } catch (err) {
      setError(userErrorMessage(err, "Failed. Try again."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div className={BOX}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">{heading}</span>
        <Chip variant="accent">{NOTE_KIND_LABELS[draft.kind]}</Chip>
        <select
          aria-label="Topic"
          value={draft.topic ?? ""}
          disabled={pending}
          onChange={(e) => setDraft({ ...draft, topic: (e.target.value || null) as NoteTopic | null })}
          className={SELECT}
        >
          <option value="">No topic</option>
          {topicsForKind(draft.kind).map((id) => (
            <option key={id} value={id}>
              {NOTE_TOPICS[id].label}
            </option>
          ))}
        </select>
      </div>
      {draft.kind === "vocabulary" && draft.lemma && (
        <p className="mt-2 text-muted-foreground">
          Word: <span className="font-medium text-foreground">{draft.lemma}</span>
          {draft.byEar && " · by ear"}
        </p>
      )}
      <Input
        className="mt-2"
        aria-label="Point"
        value={draft.point}
        maxLength={160}
        disabled={pending}
        onChange={(e) => setDraft({ ...draft, point: e.target.value })}
      />
      {editing ? (
        <Textarea
          className="mt-2 min-h-[120px]"
          aria-label="Note"
          value={draft.body}
          maxLength={BODY_MAX}
          disabled={pending}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
        />
      ) : (
        <div className="mt-2 text-foreground">
          <TcfMarkdown>{draft.body}</TcfMarkdown>
        </div>
      )}
      {redoing && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            aria-label="Kind"
            value={redoKind}
            disabled={pending}
            onChange={(e) => setRedoKind(e.target.value as TcfNoteKind)}
            className={SELECT}
          >
            {NOTE_KINDS.map((k) => (
              <option key={k} value={k}>
                {NOTE_KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <Input
            className="min-w-0 flex-1"
            aria-label="Focus"
            placeholder="What to save, e.g. ferme les yeux"
            value={focus}
            maxLength={FOCUS_MAX}
            disabled={pending}
            onChange={(e) => setFocus(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") redo();
            }}
          />
          <Button size="sm" onClick={redo} disabled={pending}>
            {pending ? "Redoing…" : "Redo"}
          </Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={add} disabled={pending || !draft.point.trim() || !draft.body.trim()}>
          Add
        </Button>
        {!editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={pending}>
            Edit
          </Button>
        )}
        {onRedo && !redoing && (
          <Button size="sm" variant="outline" onClick={() => setRedoing(true)} disabled={pending}>
            Redo
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => {
            setStatus("dismissed");
            onDismissed?.();
          }} disabled={pending}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}

function DuplicateNotice({ noteId, point, onDismissed }: { noteId: string; point: string; onDismissed?: () => void }) {
  const [status, setStatus] = useState<Status>("draft");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  if (status === "dismissed") return null;
  if (status === "revived") return <p className={BOX}>Back in review · {point}</p>;

  async function revive() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await reviveNote(noteId);
      setStatus("revived");
    } catch (err) {
      setError(userErrorMessage(err, "Failed. Try again."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div className={BOX}>
      <p className="text-foreground">Already in notebook · {point}</p>
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={revive} disabled={pending}>
          Review again
        </Button>
        <Button size="sm" variant="ghost" onClick={() => {
            setStatus("dismissed");
            onDismissed?.();
          }} disabled={pending}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
