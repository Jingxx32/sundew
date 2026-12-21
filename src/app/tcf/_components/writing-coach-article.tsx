"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  addCoachArticleEntry,
  editCoachArticleEntry,
  moveCoachArticleEntry,
  removeCoachArticleEntry,
  type WritingCoachArticleDTO,
} from "@/lib/actions/tcf-writing-coach";
import { articleParagraphs } from "@/lib/tcf-writing/coach/article";
import type { CoachArticleEntry, CoachSuggestion, IdeaMap } from "@/lib/tcf-writing/coach/schemas";
import { userErrorMessage } from "@/lib/user-error";
import { cn } from "@/lib/utils";

export const ROLE_LABELS: Record<IdeaMap["parts"][number]["role"], string> = {
  opening: "Opening",
  main: "Main",
  ending: "Ending",
};

const OFFICIAL_RANGE = [60, 120] as const;
const SAVE_FAILED = "Couldn't save your article. Try again.";
const ICON_BUTTON =
  "rounded-md p-1 text-muted-foreground hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

function partLabel(ideaMap: IdeaMap | null, partId: string | null): string {
  const part = ideaMap?.parts.find((p) => p.id === partId);
  return part ? ROLE_LABELS[part.role] : "Other";
}

/** Runs one article action and reports the new article, or a display-safe error. */
function useArticleAction(onChange: (next: WritingCoachArticleDTO) => void) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<WritingCoachArticleDTO>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        onChange(await action());
        onDone?.();
      } catch (err) {
        setError(userErrorMessage(err, SAVE_FAILED));
      }
    });
  }

  return { pending, error, run };
}

/**
 * The learner's article while coaching. Only the learner changes it: they add the coach's
 * suggestions or their own sentences, edit and delete entries. The count is `countWords`, the
 * same as the answer box.
 */
export function WritingCoachArticle({
  sessionId,
  ideaMap,
  article,
  articleWords,
  onChange,
  disabled = false,
}: {
  sessionId: string;
  ideaMap: IdeaMap | null;
  article: CoachArticleEntry[];
  articleWords: number;
  onChange: (next: WritingCoachArticleDTO) => void;
  disabled?: boolean;
}) {
  const { pending, error, run } = useArticleAction(onChange);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [minTarget, maxTarget] = ideaMap?.taskCheck.wordTarget ?? [80, 110];
  const busy = disabled || pending;

  const countClass =
    articleWords >= minTarget && articleWords <= maxTarget
      ? "text-success"
      : articleWords < OFFICIAL_RANGE[0] || articleWords > OFFICIAL_RANGE[1]
        ? "text-warning"
        : "text-foreground";

  return (
    <div className="space-y-3 rounded-[14px] border border-border bg-surface px-4 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.1em] text-accent">My article</span>
          <span className={cn("text-sm font-semibold tabular-nums", countClass)}>{articleWords} words</span>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          target {minTarget}–{maxTarget} · official {OFFICIAL_RANGE[0]}–{OFFICIAL_RANGE[1]}
        </span>
      </div>

      {article.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Sentences you add from the coach appear here. Only you can change this text.
        </p>
      ) : (
        <div className="space-y-2.5">
          {articleParagraphs(article).map((paragraph) => (
            <div key={paragraph.entries[0].id} className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                {partLabel(ideaMap, paragraph.partId)}
              </p>
              {paragraph.entries.map((entry) =>
                editing?.id === entry.id ? (
                  <div key={entry.id} className="space-y-2">
                    <textarea
                      value={editing.text}
                      onChange={(e) => setEditing({ id: entry.id, text: e.target.value })}
                      rows={2}
                      aria-label="Edit sentence"
                      className="w-full resize-none rounded-xl border border-border bg-surface px-3 py-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:text-sm"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || !editing.text.trim()}
                        onClick={() =>
                          run(() => editCoachArticleEntry(sessionId, entry.id, editing.text), () => setEditing(null))
                        }
                      >
                        Save
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div key={entry.id} className="group flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-sm leading-relaxed text-foreground">{entry.text}</p>
                    <div className="flex shrink-0 gap-0.5">
                      <button
                        type="button"
                        disabled={busy || article[0].id === entry.id}
                        onClick={() => run(() => moveCoachArticleEntry(sessionId, entry.id, -1))}
                        aria-label="Move sentence up"
                        className={ICON_BUTTON}
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || article.at(-1)?.id === entry.id}
                        onClick={() => run(() => moveCoachArticleEntry(sessionId, entry.id, 1))}
                        aria-label="Move sentence down"
                        className={ICON_BUTTON}
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditing({ id: entry.id, text: entry.text })}
                        aria-label="Edit sentence"
                        className={ICON_BUTTON}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run(() => removeCoachArticleEntry(sessionId, entry.id))}
                        aria-label="Delete sentence"
                        className={cn(ICON_BUTTON, "hover:text-danger")}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ),
              )}
            </div>
          ))}
        </div>
      )}

      {adding !== null ? (
        <div className="space-y-2">
          <textarea
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            rows={2}
            aria-label="Your own sentence"
            placeholder="Write a sentence in French…"
            className="w-full resize-none rounded-xl border border-border bg-surface px-3 py-2 text-base text-foreground placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:text-sm"
          />
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || !adding.trim()}
              onClick={() =>
                run(
                  () =>
                    addCoachArticleEntry(sessionId, {
                      text: adding,
                      partId: ideaMap?.focusPartId ?? article.at(-1)?.partId ?? null,
                    }),
                  () => setAdding(null),
                )
              }
            >
              Add
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setAdding(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setAdding("")}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add my own sentence
        </Button>
      )}

      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** A sentence the coach accepted, shown under its reply; it reaches the article only when added. */
export function CoachSuggestionCard({
  sessionId,
  suggestion,
  added,
  onChange,
  disabled = false,
}: {
  sessionId: string;
  suggestion: CoachSuggestion;
  added: boolean;
  onChange: (next: WritingCoachArticleDTO) => void;
  disabled?: boolean;
}) {
  const { pending, error, run } = useArticleAction(onChange);

  return (
    <div className="max-w-[85%] space-y-1.5 rounded-[10px] border border-dashed border-border bg-surface px-3 py-2">
      <p className="text-sm leading-relaxed text-foreground">{suggestion.french}</p>
      {added ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Added to your article
        </span>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || pending}
          onClick={() => run(() => addCoachArticleEntry(sessionId, { suggestionId: suggestion.id }))}
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          Add to article
        </Button>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
