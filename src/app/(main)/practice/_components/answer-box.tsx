"use client";

import { countWords } from "@/lib/cefr";
import { cn } from "@/lib/utils";

/** Where a French answer is typed, with its word count against the task's range. */
export function AnswerBox({
  value,
  onChange,
  minWords,
  maxWords,
  label,
  saved,
  disabled,
  tall = false,
}: {
  value: string;
  onChange: (value: string) => void;
  minWords: number;
  maxWords: number;
  /** Name of the field for screen readers. */
  label: string;
  /** The draft is kept in this browser. */
  saved: boolean;
  disabled?: boolean;
  /** Beside the task on wide screens: fills the height next to it. */
  tall?: boolean;
}) {
  const words = countWords(value);
  const over = words > maxWords;
  return (
    <div>
      <textarea
        lang="fr"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Écrivez votre réponse en français…"
        disabled={disabled}
        rows={12}
        className={cn(
          "block min-h-40 w-full resize-y rounded-xl border border-border bg-surface px-5 py-4 text-base leading-relaxed text-foreground transition-colors placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50",
          tall && "xl:h-[calc(100dvh-var(--site-header-height)-16rem)]",
        )}
      />
      <div className="mt-2 flex items-center justify-between gap-4 text-sm tabular-nums text-muted-foreground">
        <span className={cn(words > 0 && "font-medium", words >= minWords && !over ? "text-success" : words > 0 && "text-warning")}>
          {words} {words === 1 ? "word" : "words"} · aim for {minWords}–{maxWords}
          {over && " (over the limit)"}
        </span>
        {saved && <span>Draft saved</span>}
      </div>
    </div>
  );
}
