"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { addTutorCard, reviveNote } from "@/lib/actions/tcf-notebook";
import type { CardDraft as CardDraftData, CardProposalResult } from "@/lib/tcf/tutor/schemas";
import { userErrorMessage } from "@/lib/user-error";
import { NOTE_KIND_LABELS } from "@/lib/tcf/display";
import { NOTE_TOPICS, topicsForKind, type NoteTopic } from "@/lib/tcf/notebook/topics";

type Status = "draft" | "added" | "dismissed" | "revived";

const BOX = "mt-3 rounded-lg border border-border/60 bg-surface-muted/60 px-4 py-3 text-sm";

export function CardDraft({
  messageId,
  proposal,
  onAdded,
  onDismissed,
}: {
  messageId: string;
  proposal: CardProposalResult;
  onAdded?: (point: string) => void;
  /** Called when the learner dismisses the draft or notice, so Make card can come back. */
  onDismissed?: () => void;
}) {
  if (proposal.type === "none") return null;
  if (proposal.type === "duplicate") return <DuplicateNotice noteId={proposal.noteId} point={proposal.point} onDismissed={onDismissed} />;
  return <DraftEditor messageId={messageId} initial={proposal.draft} onAdded={onAdded} onDismissed={onDismissed} />;
}

function DraftEditor({
  messageId,
  initial,
  onAdded,
  onDismissed,
}: {
  messageId: string;
  initial: CardDraftData;
  onAdded?: (point: string) => void;
  onDismissed?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<Status>("draft");
  const [editing, setEditing] = useState(false);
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

  return (
    <div className={BOX}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">Add to notebook?</span>
        <Chip variant="accent">{NOTE_KIND_LABELS[draft.kind]}</Chip>
        <select
          aria-label="Topic"
          value={draft.topic ?? ""}
          disabled={pending}
          onChange={(e) => setDraft({ ...draft, topic: (e.target.value || null) as NoteTopic | null })}
          className="h-8 rounded-[var(--radius-field)] border border-border bg-surface px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent/30"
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
      {editing && (
        <div className="mt-2 space-y-2">
          <Textarea
            className="min-h-[72px]"
            aria-label="Front"
            value={draft.front}
            maxLength={400}
            disabled={pending}
            onChange={(e) => setDraft({ ...draft, front: e.target.value })}
          />
          <Textarea
            className="min-h-[72px]"
            aria-label="Back"
            value={draft.back}
            maxLength={400}
            disabled={pending}
            onChange={(e) => setDraft({ ...draft, back: e.target.value })}
          />
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={add} disabled={pending || !draft.point.trim() || !draft.front.trim() || !draft.back.trim()}>
          Add
        </Button>
        {!editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={pending}>
            Edit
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
