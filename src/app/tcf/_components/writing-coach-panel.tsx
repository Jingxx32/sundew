"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Loader2,
  PenLine,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useTutorActivity } from "@/components/companion/companion-provider";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import type {
  WritingCoachArticleDTO,
  WritingCoachMessageDTO,
  WritingCoachSessionDTO,
} from "@/lib/actions/tcf-writing-coach";
import { isSuggestionAdded } from "@/lib/tcf-writing/coach/article";
import {
  COACH_MAX_TURNS,
  parseCoachEvents,
  type CoachSessionStatus,
  type CoachSuggestion,
  type IdeaMap,
} from "@/lib/tcf-writing/coach/schemas";
import { routeErrorMessage } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { TcfMarkdown } from "./explanation-panel";
import { CoachSuggestionCard, ROLE_LABELS, WritingCoachArticle } from "./writing-coach-article";

/** A failed coach request whose message is display-safe; other thrown errors show a generic line. */
class CoachRequestError extends Error {}

function IdeaMapCard({ ideaMap }: { ideaMap: IdeaMap }) {
  const [open, setOpen] = useState(true);
  const doneCount = ideaMap.parts.filter((p) => p.status === "done").length;

  return (
    <div className="rounded-[14px] border border-border bg-surface-muted/70">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 rounded-[14px] px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">Idea map</span>
          <Chip>
            {doneCount}/{ideaMap.parts.length} parts done
          </Chip>
          <Chip>
            {ideaMap.taskCheck.audience} · {ideaMap.taskCheck.pronoun}
          </Chip>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="space-y-2.5 border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">{ideaMap.taskCheck.asks}</p>
          <div className="space-y-2">
            {ideaMap.parts.map((part) => {
              const isFocus = ideaMap.focusPartId === part.id;
              return (
                <div
                  key={part.id}
                  className={cn(
                    "rounded-[10px] border bg-surface px-3 py-2.5 text-sm",
                    isFocus ? "border-accent/60 ring-1 ring-accent/20" : "border-border",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {part.status === "done" ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    ) : isFocus || part.status === "coaching" ? (
                      <PenLine className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                          {ROLE_LABELS[part.role]}
                        </span>
                        <span className="text-xs text-muted-foreground">~{part.wordBudget}w</span>
                        {part.connector && <Chip className="text-[11px]">{part.connector}</Chip>}
                      </div>
                      <p className="text-xs text-foreground">{part.ideas.join(" · ")}</p>
                      {part.tenses.length > 0 && (
                        <p className="text-[11px] text-muted-foreground">
                          Tense: {part.tenses.map((t) => `${t.name} (${t.why})`).join("; ")}
                        </p>
                      )}
                      {part.keyPhrases.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {part.keyPhrases.map((kp, i) => (
                            <span
                              key={`${part.id}-kp-${i}`}
                              className="inline-flex flex-wrap items-center rounded-md bg-surface-muted px-2 py-0.5 text-xs text-foreground"
                            >
                              <strong className="font-semibold">{kp.fr}</strong>
                              <span className="ml-1 text-muted-foreground">({kp.meaning})</span>
                              {kp.trap && <span className="ml-1.5 text-warning">· {kp.trap}</span>}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function WritingCoachPanel({
  session,
  onSessionChange,
  onReset,
  onExitToRewrite,
  resetting = false,
}: {
  session: WritingCoachSessionDTO;
  onSessionChange: (next: WritingCoachSessionDTO) => void;
  onReset: () => void;
  onExitToRewrite: () => void;
  resetting?: boolean;
}) {
  const [input, setInput] = useState("");
  const [hasIdeasPicked, setHasIdeasPicked] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const hasIdeasChosen = hasIdeasPicked || session.messages.length > 0;
  const [toolStatus, setToolStatus] = useState<string | null>(null);
  const [partial, setPartial] = useState<{ userText: string; assistantText: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef(session);
  const controllerRef = useRef<AbortController | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const report = useTutorActivity();

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [session.messages.length, partial?.assistantText, toolStatus]);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      report("idle");
    };
  }, [report]);

  async function sendTurn(text: string, mode: "chat" | "brainstorm") {
    if (streaming || sessionRef.current.status !== "active") return;
    if (mode === "chat" && !text.trim()) return;

    const userText =
      mode === "brainstorm" ? text.trim() || "No ideas yet — give me some content ideas to talk about." : text.trim();
    setError(null);
    setHasIdeasPicked(true);
    setStreaming(true);
    setToolStatus(null);
    setPartial({ userText, assistantText: "" });
    if (mode === "chat") setInput("");
    report("think");

    const ctrl = new AbortController();
    controllerRef.current = ctrl;

    let assistantAccum = "";
    let latestIdeaMap = sessionRef.current.ideaMap;
    let latestStatus: CoachSessionStatus = sessionRef.current.status;
    const turnSuggestions: CoachSuggestion[] = [];
    let latestTurnCount = sessionRef.current.turnCount;
    let savedMessageId: string | null = null;
    let streamError: string | null = null;

    try {
      const res = await fetch("/api/tcf/writing/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionRef.current.id, message: text.trim(), mode }),
        signal: ctrl.signal,
      });

      if (!res.ok || !res.body) {
        throw new CoachRequestError((await routeErrorMessage(res, "Couldn't reach the writing coach. Try again.")).message);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseCoachEvents(buffer);
        buffer = parsed.rest;

        for (const ev of parsed.events) {
          if (ev.type === "tool_status") {
            setToolStatus(ev.label);
          } else if (ev.type === "idea_map") {
            latestIdeaMap = ev.ideaMap;
            latestStatus = ev.sessionStatus;
            onSessionChange({
              ...sessionRef.current,
              ideaMap: latestIdeaMap,
              status: latestStatus,
            });
          } else if (ev.type === "suggestion") {
            turnSuggestions.push(ev.suggestion);
          } else if (ev.type === "delta") {
            setToolStatus(null);
            if (!assistantAccum && ev.text) report("talk");
            assistantAccum += ev.text;
            setPartial({ userText, assistantText: assistantAccum });
          } else if (ev.type === "done") {
            savedMessageId = ev.messageId;
            latestTurnCount = ev.turnCount;
          } else if (ev.type === "error") {
            streamError = ev.message ?? "Coach reply interrupted. Try again.";
          }
        }
      }

      if (streamError) {
        setError(streamError);
        report("spill");
      } else if (savedMessageId) {
        const nextMessages: WritingCoachMessageDTO[] = [
          ...sessionRef.current.messages,
          {
            id: `u-${savedMessageId}`,
            role: "user",
            content: userText,
            partId: latestIdeaMap?.focusPartId ?? null,
            suggestions: null,
          },
          {
            id: savedMessageId,
            role: "assistant",
            content: assistantAccum || "Ready for your next step!",
            partId: latestIdeaMap?.focusPartId ?? null,
            suggestions: turnSuggestions.length > 0 ? turnSuggestions : null,
          },
        ];
        onSessionChange({
          ...sessionRef.current,
          ideaMap: latestIdeaMap,
          status: latestStatus,
          turnCount: latestTurnCount,
          messages: nextMessages,
        });
        report("done");
      } else {
        report("idle");
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof CoachRequestError ? err.message : "Coach reply interrupted. Try again.");
        if (mode === "chat") setInput(text);
        report("spill");
      }
    } finally {
      setStreaming(false);
      setToolStatus(null);
      setPartial(null);
      controllerRef.current = null;
    }
  }

  function applyArticle(next: WritingCoachArticleDTO) {
    onSessionChange({ ...sessionRef.current, article: next.article, articleWords: next.articleWords });
  }

  const atLimit = session.turnCount >= COACH_MAX_TURNS;
  const isCompleted = session.status === "completed";

  return (
    <div className="space-y-4 rounded-[18px] border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          <span className="text-sm font-semibold">Writing Coach</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {session.turnCount}/{COACH_MAX_TURNS} turns
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onReset} disabled={streaming || resetting}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Start over
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onExitToRewrite} disabled={streaming}>
            Answer box
          </Button>
        </div>
      </div>

      {session.ideaMap && <IdeaMapCard ideaMap={session.ideaMap} />}

      {(session.ideaMap || session.article.length > 0) && (
        <WritingCoachArticle
          sessionId={session.id}
          ideaMap={session.ideaMap}
          article={session.article}
          articleWords={session.articleWords}
          onChange={applyArticle}
          disabled={streaming}
        />
      )}

      {/* 0-AI-call binary opening */}
      {session.messages.length === 0 && !partial && (
        <div className="space-y-3 rounded-[14px] bg-surface-muted px-4 py-4">
          <p className="text-sm font-medium text-foreground">
            Do you already have ideas about what you want to say?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={hasIdeasChosen ? "default" : "outline"}
              onClick={() => {
                setHasIdeasPicked(true);
                setTimeout(() => inputRef.current?.focus(), 0);
              }}
              disabled={streaming}
            >
              Yes, I&apos;ll share my ideas
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => sendTurn("", "brainstorm")}
              disabled={streaming}
            >
              No, give me content ideas
            </Button>
          </div>
          {hasIdeasChosen && (
            <p className="text-xs text-muted-foreground">
              Write your ideas below in English, Chinese, French, or a mix — any order is fine.
            </p>
          )}
        </div>
      )}

      {/* Conversation thread */}
      {(session.messages.length > 0 || partial) && (
        <div ref={scrollerRef} className="max-h-[420px] space-y-3 overflow-y-auto overscroll-contain pr-1">
          {session.messages.map((m) => (
            <div key={m.id} className={cn("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-[14px] px-3.5 py-2.5 text-sm leading-relaxed",
                  m.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-surface-muted/60 text-foreground",
                )}
              >
                {m.role === "user" ? <p className="whitespace-pre-wrap">{m.content}</p> : <TcfMarkdown>{m.content}</TcfMarkdown>}
              </div>
              {m.suggestions?.map((suggestion) => (
                <CoachSuggestionCard
                  key={suggestion.id}
                  sessionId={session.id}
                  suggestion={suggestion}
                  added={isSuggestionAdded(session.article, suggestion.id)}
                  onChange={applyArticle}
                  disabled={streaming}
                />
              ))}
            </div>
          ))}

          {partial && (
            <>
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-[14px] bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground">
                  <p className="whitespace-pre-wrap">{partial.userText}</p>
                </div>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[85%] space-y-1.5 rounded-[14px] border border-border bg-surface-muted/60 px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                  {toolStatus && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                      <span>{toolStatus}</span>
                    </div>
                  )}
                  {partial.assistantText ? (
                    <TcfMarkdown>{partial.assistantText}</TcfMarkdown>
                  ) : !toolStatus ? (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
                  ) : null}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {error && <p className="text-xs text-danger">{error}</p>}

      {isCompleted ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-success-soft px-4 py-3">
          <p className="text-sm text-foreground">
            All parts covered ({session.articleWords} words in your article). Ready to write your final message!
          </p>
          <Button type="button" size="sm" onClick={onExitToRewrite}>
            Rewrite in answer box
          </Button>
        </div>
      ) : atLimit ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-surface-muted px-4 py-3">
          <p className="text-xs text-muted-foreground">
            Session turn limit reached. Move to the answer box or start a fresh session.
          </p>
          <Button type="button" size="sm" onClick={onExitToRewrite}>
            Go to answer box
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendTurn(input, "chat");
          }}
          className="flex items-end gap-2"
        >
          <textarea
            ref={inputRef}
            value={input}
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
                sendTurn(input, "chat");
              }
            }}
            rows={2}
            disabled={streaming}
            aria-label="Message to writing coach"
            placeholder={
              session.messages.length === 0
                ? "Share your ideas in English, Chinese, French, or a mix…"
                : "Write your sentence or ask a question…"
            }
            className="min-h-[44px] flex-1 resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base text-foreground placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50 sm:text-sm"
          />
          <Button type="submit" size="icon" disabled={streaming || !input.trim()} aria-label="Send message">
            {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </Button>
        </form>
      )}
    </div>
  );
}
