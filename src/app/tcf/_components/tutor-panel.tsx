"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, BookmarkCheck, Plus } from "lucide-react";
import { useTutorActivity } from "@/components/companion/companion-provider";
import { PetSprite } from "@/components/companion/pet-sprite";
import type { PetMood } from "@/components/companion/state";
import { Button } from "@/components/ui/button";
import { getTutorThread, proposeTutorCard, type TutorThreadMessage } from "@/lib/actions/tcf-notebook";
import { parseEvents } from "@/lib/tcf/tutor/ndjson";
import type { CardProposalItem } from "@/lib/tcf/tutor/schemas";
import { USER_ERROR_MESSAGES, userErrorMessage, type UserErrorCode } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { CardDraft, type RedoChoice } from "./card-draft";
import { TcfMarkdown } from "./explanation-panel";

type Turn = { id: string; role: "user" | "assistant"; content: string; points: string[] };
type ProposalSlot = { key: string; item: CardProposalItem };
type Failure = { message: string; retry: boolean };
/** Make card state per answer, besides pending drafts/duplicates kept in `proposals`. */
type Drafting = "drafting" | "none" | { error: string };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

function toTurn(m: TutorThreadMessage): Turn {
  return { id: m.id, role: m.role, content: m.content, points: m.notes.map((n) => n.point) };
}

async function failureOf(res: Response): Promise<Failure> {
  const body: unknown = await res.json().catch(() => null);
  const code = (body as { code?: unknown } | null)?.code;
  if (typeof code === "string" && Object.hasOwn(USER_ERROR_MESSAGES, code)) {
    return { message: USER_ERROR_MESSAGES[code as UserErrorCode], retry: false };
  }
  return { message: "Answer interrupted. Retry", retry: true };
}

export function TutorPanel({
  questionId,
  chosen,
  revealed,
  avatarActs,
}: {
  questionId: string;
  chosen: number | null;
  /** False before the learner answers: the tutor gets no key, and Make card drafts without it. */
  revealed: boolean;
  /** The chat avatar moves only where this panel covers the page duck, so there is never a second one acting. */
  avatarActs: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [partial, setPartial] = useState<{ ask: string; text: string } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [proposals, setProposals] = useState<Record<string, ProposalSlot[]>>({});
  const [drafting, setDrafting] = useState<Record<string, Drafting>>({});
  const slotSeq = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const lastAsk = useRef("");
  const alive = useRef(true);
  const scroller = useRef<HTMLDivElement>(null);
  const report = useTutorActivity();

  // Follow the conversation when already near the bottom, without yanking learners scrolling up.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 96) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns, partial?.text, proposals, failure]);

  useEffect(() => {
    alive.current = true;
    getTutorThread(questionId)
      .then((thread) => alive.current && setTurns(thread.map(toTurn)))
      .catch(() => {});
    return () => {
      alive.current = false;
      controller.current?.abort();
      report("idle");
    };
  }, [questionId, report]);

  function makeCard(messageId: string) {
    if (drafting[messageId] === "drafting") return;
    setDrafting((d) => ({ ...d, [messageId]: "drafting" }));
    proposeTutorCard(messageId, revealed)
      .then((result) => {
        if (!alive.current) return;
        if (result.type === "none") setDrafting((d) => ({ ...d, [messageId]: "none" }));
        else {
          const slots: ProposalSlot[] = result.items.map((item) => ({
            key: `${messageId}-${++slotSeq.current}`,
            item,
          }));
          setProposals((p) => ({ ...p, [messageId]: slots }));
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

  /** Redo from one draft: a new draft goes back to the editor; a duplicate replaces just that slot. */
  async function redo(messageId: string, slotKey: string, choice: RedoChoice): Promise<CardProposalItem | null> {
    const result = await proposeTutorCard(messageId, revealed, choice);
    const first = result.type === "items" ? (result.items[0] ?? null) : null;
    if (alive.current && first?.type === "duplicate") {
      setProposals((p) => {
        const list = p[messageId];
        if (!list) return p;
        return { ...p, [messageId]: list.map((s) => (s.key === slotKey ? { key: s.key, item: first } : s)) };
      });
    }
    return first;
  }

  function removeSlot(messageId: string, slotKey: string) {
    setProposals((p) => {
      const list = p[messageId]?.filter((s) => s.key !== slotKey);
      if (!list || list.length === 0) {
        const rest = { ...p };
        delete rest[messageId];
        return rest;
      }
      return { ...p, [messageId]: list };
    });
  }

  function added(messageId: string, slotKey: string, point: string) {
    setTurns((t) =>
      t.map((m) =>
        m.id === messageId
          ? { ...m, points: m.points.includes(point) ? m.points : [...m.points, point] }
          : m,
      ),
    );
    removeSlot(messageId, slotKey);
    report("saved");
  }

  function dismissed(messageId: string, slotKey: string) {
    removeSlot(messageId, slotKey);
  }

  function dismissAll(messageId: string) {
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
    report("think");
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
        report("spill");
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
        const silent = !text;
        for (const ev of parsed.events) {
          if (ev.type === "delta") text += ev.text;
          else if (ev.type === "done") doneId = ev.messageId;
          else failed = true;
        }
        if (ctl.signal.aborted) return;
        setPartial({ ask, text });
        if (silent && text) report("talk");
      }
      if (ctl.signal.aborted) return;
      if (doneId === null) {
        setFailure({ message: "Answer interrupted. Retry", retry: true });
        report("spill");
        return;
      }
      const messageId = doneId;
      setTurns((t) => [
        ...t,
        { id: `u-${messageId}`, role: "user", content: ask, points: [] },
        { id: messageId, role: "assistant", content: text, points: [] },
      ]);
      setPartial(null);
      setInput("");
      report("done");
    } catch (err) {
      if (isAbort(err) || ctl.signal.aborted) return;
      setFailure({ message: "Answer interrupted. Retry", retry: true });
      report("spill");
    } finally {
      if (controller.current === ctl && !ctl.signal.aborted) setStreaming(false);
    }
  }

  const quickPrompts = revealed
    ? [
        "Why is the correct option right?",
        "Why are the other options wrong?",
        "Break down the key grammar here",
      ]
    : [
        "Give me a subtle hint without revealing the answer",
        "Explain the key vocabulary in this question",
      ];

  const canSend = !streaming && input.trim().length > 0;

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Tutor">
      <div ref={scroller} data-tutor-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5">
        {turns.length === 0 && !partial && !failure && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface-blue/55 p-3">
              <TutorAvatar size="md" mood="idle" animated={avatarActs} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Sundew Tutor</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Ask about a word, a sentence, or an option in this question.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void send(prompt)}
                  className="rounded-2xl border border-border bg-surface-muted/70 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:border-accent/40 hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:bg-accent-soft"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.length > 0 && (
          <ul className="mb-4 space-y-3">
            {turns.map((t) => (
              <li key={t.id} className={t.role === "user" ? "flex justify-end" : "flex items-start gap-2 text-sm"}>
                {t.role === "user" ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-foreground">
                    {t.content}
                  </div>
                ) : (
                  <>
                    <TutorAvatar mood="idle" animated={false} className="mt-0.5" />
                    <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-border/70 bg-surface-muted/45 px-3.5 py-3">
                      <TcfMarkdown>{t.content}</TcfMarkdown>
                      {t.points.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {t.points.map((point, idx) => (
                            <span
                              key={`${point}-${idx}`}
                              className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success"
                            >
                              <BookmarkCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Added · {point}
                            </span>
                          ))}
                        </div>
                      )}
                      {proposals[t.id]?.length ? (
                        <div>
                          {proposals[t.id].length > 1 && (
                            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                              <span>{proposals[t.id].length} points found</span>
                              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => dismissAll(t.id)}>
                                Dismiss all
                              </Button>
                            </div>
                          )}
                          {proposals[t.id].map((slot, idx) => (
                            <CardDraft
                              key={slot.key}
                              messageId={t.id}
                              proposal={slot.item}
                              heading={
                                proposals[t.id].length > 1
                                  ? `Point ${idx + 1} of ${proposals[t.id].length}`
                                  : "Add to notebook?"
                              }
                              onAdded={(point) => added(t.id, slot.key, point)}
                              onRedo={(choice) => redo(t.id, slot.key, choice)}
                              onDismissed={() => dismissed(t.id, slot.key)}
                            />
                          ))}
                        </div>
                      ) : (
                        <MakeCard
                          state={drafting[t.id]}
                          hasSaved={t.points.length > 0}
                          onClick={() => makeCard(t.id)}
                        />
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {partial && (
          <div className="mb-4 space-y-3 text-sm">
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2.5 font-medium text-foreground">
                {partial.ask}
              </div>
            </div>
            {partial.text ? (
              <div className="flex items-start gap-2">
                <TutorAvatar mood={streaming ? "talk" : "spill"} animated={avatarActs} className="mt-0.5" />
                <div aria-busy={streaming} className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-border/70 bg-surface-muted/45 px-3.5 py-3">
                  <TcfMarkdown>{partial.text}</TcfMarkdown>
                  {streaming && <Dots className="mt-1.5" />}
                </div>
              </div>
            ) : (
              streaming && (
                <div className="flex items-center gap-2">
                  <TutorAvatar mood="think" animated={avatarActs} />
                  <div role="status" className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md bg-surface-muted px-3.5 py-2.5 text-muted-foreground">
                    <Dots />
                    <span>Thinking…</span>
                  </div>
                </div>
              )
            )}
          </div>
        )}
        {failure && (
          <p role="alert" className="mb-3 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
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

      <form
        className="border-t border-border/70 bg-surface p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input.trim());
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface-muted/40 p-1.5 pl-3.5 focus-within:border-accent/40 focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/25">
          <textarea
            rows={2}
            value={input}
            disabled={streaming}
            maxLength={1000}
            placeholder={streaming ? "The tutor is answering…" : "Ask your question…"}
            aria-label="Question for the tutor"
            onChange={(e) => {
              setInput(e.target.value);
              report(e.target.value.trim() ? "listen" : "idle");
            }}
            onFocus={() => report(input.trim() ? "listen" : "idle")}
            // Sending disables the focused field, which blurs it while the duck is already thinking.
            onBlur={() => !streaming && report("idle")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(input.trim());
              }
            }}
            className="max-h-28 min-h-[42px] flex-1 resize-none bg-transparent py-1.5 text-base leading-snug text-foreground outline-none placeholder:text-subtle-foreground disabled:opacity-50 sm:text-sm"
          />
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send question"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:bg-surface-muted disabled:text-subtle-foreground"
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
}

/** Compact Sundew avatar used in the tutor welcome banner, answers, and thinking state. */
function TutorAvatar({
  mood,
  size = "sm",
  animated = false,
  className,
}: {
  mood: PetMood;
  size?: "sm" | "md";
  animated?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "shrink-0 rounded-full border border-border bg-surface",
        size === "md" ? "size-12 p-1" : "size-8 p-0.5",
        className,
      )}
    >
      <PetSprite mood={mood} facing="right" shadow={false} animated={animated} />
    </div>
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

function MakeCard({ state, hasSaved, onClick }: { state: Drafting | undefined; hasSaved: boolean; onClick: () => void }) {
  const busy = state === "drafting";
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button size="sm" variant="outline" onClick={onClick} disabled={busy}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        {busy ? "Drafting…" : hasSaved ? "Add another" : "Add to notebook"}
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
