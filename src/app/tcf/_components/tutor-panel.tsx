"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { getTutorThread, proposeTutorCard, type TutorThreadMessage } from "@/lib/actions/tcf-notebook";
import { parseEvents } from "@/lib/tcf/tutor/ndjson";
import type { CardProposalResult } from "@/lib/tcf/tutor/schemas";
import { USER_ERROR_MESSAGES, userErrorMessage, type UserErrorCode } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { CardDraft, type RedoChoice } from "./card-draft";
import { TcfMarkdown } from "./explanation-panel";

type Turn = { id: string; role: "user" | "assistant"; content: string; point: string | null };
type Failure = { message: string; retry: boolean };
/** Make card state per answer, besides a draft or duplicate kept in `proposals`. */
type Drafting = "drafting" | "none" | { error: string };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

function toTurn(m: TutorThreadMessage): Turn {
  return { id: m.id, role: m.role, content: m.content, point: m.note?.point ?? null };
}

async function failureOf(res: Response): Promise<Failure> {
  const body: unknown = await res.json().catch(() => null);
  const code = (body as { code?: unknown } | null)?.code;
  if (typeof code === "string" && Object.hasOwn(USER_ERROR_MESSAGES, code)) {
    return { message: USER_ERROR_MESSAGES[code as UserErrorCode], retry: false };
  }
  return { message: "Answer interrupted. Retry", retry: true };
}

export type TutorStatus = { answers: number; streaming: boolean };

export function TutorPanel({
  questionId,
  chosen,
  revealed,
  onStatus,
}: {
  questionId: string;
  chosen: number | null;
  /** False before the learner answers: the tutor gets no key, and Make card drafts without it. */
  revealed: boolean;
  /** Called when the number of answers or the streaming state changes. */
  onStatus?: (status: TutorStatus) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [partial, setPartial] = useState<{ ask: string; text: string } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [proposals, setProposals] = useState<Record<string, CardProposalResult>>({});
  const [drafting, setDrafting] = useState<Record<string, Drafting>>({});
  const controller = useRef<AbortController | null>(null);
  const lastAsk = useRef("");
  const alive = useRef(true);
  const scroller = useRef<HTMLDivElement>(null);
  const answers = turns.filter((t) => t.role === "assistant").length;

  useEffect(() => {
    onStatus?.({ answers, streaming });
  }, [answers, streaming, onStatus]);

  // Follow the conversation: new turns, streamed text and a fresh draft keep the latest in view.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, partial?.text, proposals, failure]);

  useEffect(() => {
    alive.current = true;
    getTutorThread(questionId)
      .then((thread) => alive.current && setTurns(thread.map(toTurn)))
      .catch(() => {});
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, [questionId]);

  function makeCard(messageId: string) {
    if (drafting[messageId] === "drafting") return;
    setDrafting((d) => ({ ...d, [messageId]: "drafting" }));
    proposeTutorCard(messageId, revealed)
      .then((result) => {
        if (!alive.current) return;
        if (result.type === "none") setDrafting((d) => ({ ...d, [messageId]: "none" }));
        else {
          setProposals((p) => ({ ...p, [messageId]: result }));
          setDrafting((d) => {
            const rest = { ...d };
            delete rest[messageId];
            return rest;
          });
        }
      })
      .catch((err) => {
        if (alive.current) setDrafting((d) => ({ ...d, [messageId]: { error: userErrorMessage(err, "Couldn't draft a card. Try again.") } }));
      });
  }

  /** Redo from the draft: a new draft goes back to the editor; a duplicate replaces the draft here. */
  async function redo(messageId: string, choice: RedoChoice): Promise<CardProposalResult> {
    const result = await proposeTutorCard(messageId, revealed, choice);
    if (alive.current && result.type === "duplicate") setProposals((p) => ({ ...p, [messageId]: result }));
    return result;
  }

  function added(messageId: string, point: string) {
    setTurns((t) => t.map((m) => (m.id === messageId ? { ...m, point } : m)));
    setProposals((p) => {
      const rest = { ...p };
      delete rest[messageId];
      return rest;
    });
  }

  function dismissed(messageId: string) {
    setProposals((p) => {
      const rest = { ...p };
      delete rest[messageId];
      return rest;
    });
  }

  async function send(ask: string) {
    if (streaming || !ask.trim()) return;
    controller.current?.abort();
    const ctl = new AbortController();
    controller.current = ctl;
    lastAsk.current = ask;
    setStreaming(true);
    setFailure(null);
    setPartial({ ask, text: "" });
    try {
      const res = await fetch("/api/tcf/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, chosen, revealed, ask }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) {
        const f = await failureOf(res);
        if (ctl.signal.aborted) return;
        setFailure(f);
        setPartial(null);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let text = "";
      let doneId: string | null = null;
      let failed = false;
      while (!failed && doneId === null) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseEvents(buffer);
        buffer = parsed.rest;
        for (const ev of parsed.events) {
          if (ev.type === "delta") text += ev.text;
          else if (ev.type === "done") doneId = ev.messageId;
          else failed = true;
        }
        if (ctl.signal.aborted) return;
        setPartial({ ask, text });
      }
      if (ctl.signal.aborted) return;
      if (doneId === null) {
        setFailure({ message: "Answer interrupted. Retry", retry: true });
        return;
      }
      const messageId = doneId;
      setTurns((t) => [
        ...t,
        { id: `u-${messageId}`, role: "user", content: ask, point: null },
        { id: messageId, role: "assistant", content: text, point: null },
      ]);
      setPartial(null);
      setInput("");
    } catch (err) {
      if (isAbort(err) || ctl.signal.aborted) return;
      setFailure({ message: "Answer interrupted. Retry", retry: true });
    } finally {
      if (controller.current === ctl && !ctl.signal.aborted) setStreaming(false);
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Tutor">
      <div ref={scroller} data-tutor-scroll className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {turns.length === 0 && !partial && !failure && (
          <p className="text-sm text-muted-foreground">
            Ask about a word, a sentence or an option in this question.
          </p>
        )}
        {turns.length > 0 && (
          <ul className="mb-4 space-y-3">
            {turns.map((t) => (
              <li key={t.id} className={t.role === "user" ? "text-sm font-semibold text-foreground" : "text-sm"}>
                {t.role === "user" ? t.content : <TcfMarkdown>{t.content}</TcfMarkdown>}
                {t.point && <p className="mt-1 text-xs text-muted-foreground">Added to notebook · {t.point}</p>}
                {t.role === "assistant" && !t.point && (
                  proposals[t.id] ? (
                    <CardDraft
                      messageId={t.id}
                      proposal={proposals[t.id]}
                      onAdded={(point) => added(t.id, point)}
                      onRedo={(choice) => redo(t.id, choice)}
                      onDismissed={() => dismissed(t.id)}
                    />
                  ) : (
                    <MakeCard state={drafting[t.id]} onClick={() => makeCard(t.id)} />
                  )
                )}
              </li>
            ))}
          </ul>
        )}
        {partial && (
          <div className="mb-4 space-y-3 text-sm">
            <p className="font-semibold text-foreground">{partial.ask}</p>
            {partial.text ? (
              <div aria-busy={streaming}>
                <TcfMarkdown>{partial.text}</TcfMarkdown>
                {streaming && <Dots className="mt-1" />}
              </div>
            ) : (
              streaming && (
                <div role="status" className="inline-flex items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-muted-foreground">
                  <Dots />
                  <span>Thinking…</span>
                </div>
              )
            )}
          </div>
        )}
        {failure && (
          <p role="alert" className="mb-3 text-sm text-danger">
            {failure.retry ? (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-sm text-danger"
                onClick={() => {
                  setPartial(null);
                  void send(lastAsk.current);
                }}
              >
                {failure.message}
              </Button>
            ) : (
              failure.message
            )}
          </p>
        )}
      </div>
      <div className="border-t border-border/60 p-3">
        <Textarea
          value={input}
          className="min-h-[72px]"
          disabled={streaming}
          maxLength={1000}
          placeholder={streaming ? "The tutor is answering…" : "Ask your question…"}
          aria-label="Question for the tutor"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(input.trim());
            }
          }}
        />
      </div>
    </section>
  );
}

/** Three bouncing dots: the tutor is still working on this answer. */
function Dots({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex items-center gap-1", className)}>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 rounded-full bg-accent motion-safe:animate-bounce motion-reduce:animate-pulse"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

function MakeCard({ state, onClick }: { state: Drafting | undefined; onClick: () => void }) {
  const busy = state === "drafting";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button size="sm" variant="outline" onClick={onClick} disabled={busy}>
        {busy ? "Drafting…" : "+ Add to notebook"}
      </Button>
      {state === "none" && <span className="text-xs text-muted-foreground">Nothing to save here</span>}
      {typeof state === "object" && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </div>
  );
}
