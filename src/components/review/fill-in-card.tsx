"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lightbulb, Snail, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { frenchSpacing } from "@/lib/text";

export const BLANK = "____";

/** The sentence with its blank drawn as a line, or (after answering) filled with the answer. */
export function ClozeSentence({ sentence, fill }: { sentence: string; fill?: string }) {
  const [before, ...rest] = frenchSpacing(sentence).split(BLANK);
  const after = rest.join(BLANK);
  return (
    <p lang="fr" className="font-serif text-[20px] leading-relaxed text-foreground sm:text-[22px] sm:leading-snug">
      {before}
      {fill ? (
        <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-semibold text-accent">{fill}</span>
      ) : (
        <span aria-label="blank" className="mx-0.5 inline-block w-20 translate-y-1 border-b-2 border-accent sm:w-24" />
      )}
      {after}
    </p>
  );
}

/** Play and slow-play buttons for a sentence read aloud. */
export function ListenButtons({ onPlay, onSlow }: { onPlay: () => void; onSlow: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="soft" onClick={onPlay} aria-label="Play the sentence" className="h-10 px-4">
        <Volume2 className="h-4 w-4" aria-hidden="true" />
        Play
      </Button>
      <Button type="button" variant="ghost" onClick={onSlow} aria-label="Play the sentence slowly" className="h-10 px-3.5">
        <Snail className="h-4 w-4" aria-hidden="true" />
        Slow
      </Button>
    </div>
  );
}

/**
 * A typed fill-in question: an instruction, the sentence with one blank, English context and
 * an input with Hint, I don't know and Check. After answering the input gives way to
 * `children` (the reveal). Remount it (key) for each card.
 */
export function FillInCard({
  instruction,
  sentence,
  en,
  hint,
  audio,
  answered,
  disabled,
  onSubmit,
  onDontKnow,
  children,
}: {
  instruction?: string;
  sentence: string | null;
  /** English context; null hides it (a listening card before answering). */
  en: string | null;
  hint: string;
  audio?: { onPlay: () => void; onSlow: () => void };
  answered: boolean;
  disabled: boolean;
  onSubmit: (answer: string, hinted: boolean) => void;
  onDontKnow: () => void;
  children?: ReactNode;
}) {
  const [value, setValue] = useState("");
  const [hinted, setHinted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Only auto-focus on fine-pointer (desktop) devices so phones don't slam the keyboard over the prompt.
  useEffect(() => {
    if (!answered && typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }, [answered]);

  return (
    <div className="space-y-5">
      {instruction && <p className="text-sm font-medium text-muted-foreground">{instruction}</p>}
      {audio && !answered && <ListenButtons {...audio} />}
      {sentence && !answered && <ClozeSentence sentence={sentence} />}
      {en && !answered && <p className="text-[15px] leading-relaxed text-muted-foreground">{en}</p>}

      {answered ? (
        children
      ) : (
        <form
          className="space-y-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim() && !disabled) onSubmit(value, hinted);
          }}
        >
          <div className="flex items-center gap-2">
            <Input
              ref={inputRef}
              lang="fr"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Type the missing word…"
              enterKeyHint="done"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="The missing word"
              className="h-11 px-4 text-base"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setHinted(true)}
              disabled={hinted}
              aria-label="Show a hint"
              className="h-11 shrink-0 px-4"
            >
              <Lightbulb className="h-4 w-4" aria-hidden="true" />
              Hint
            </Button>
          </div>
          {hinted && (
            <p className="rounded-xl bg-surface-muted px-3.5 py-2.5 font-mono text-sm tracking-wide text-foreground" aria-live="polite">
              {hint}
              <span className="mt-0.5 block font-sans text-xs text-muted-foreground sm:ml-2 sm:mt-0 sm:inline">
                (a correct answer after a hint keeps the card in its box)
              </span>
            </p>
          )}
          <div className="flex items-center justify-between gap-3 pt-1">
            <Button type="button" variant="ghost" onClick={onDontKnow} disabled={disabled} className="h-11 px-4">
              I don&apos;t know
            </Button>
            <Button type="submit" size="lg" disabled={disabled || !value.trim()} className="min-w-[112px]">
              Check
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
