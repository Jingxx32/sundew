"use client";

import { useState, type ReactNode } from "react";
import { Lightbulb, Snail, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const BLANK = "____";

/** The sentence with its blank drawn as a line, or (after answering) filled with the answer. */
export function ClozeSentence({ sentence, fill }: { sentence: string; fill?: string }) {
  const [before, ...rest] = sentence.split(BLANK);
  const after = rest.join(BLANK);
  return (
    <p lang="fr" className="font-serif text-[22px] leading-snug text-foreground">
      {before}
      {fill ? (
        <span className="rounded-md bg-accent-soft px-1 font-semibold text-accent">{fill}</span>
      ) : (
        <span aria-label="blank" className="mx-0.5 inline-block w-24 translate-y-1 border-b-2 border-accent" />
      )}
      {after}
    </p>
  );
}

/** Play and slow-play buttons for a sentence read aloud. */
export function ListenButtons({ onPlay, onSlow }: { onPlay: () => void; onSlow: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Button type="button" size="sm" variant="soft" onClick={onPlay} aria-label="Play the sentence">
        <Volume2 className="h-4 w-4" aria-hidden="true" />
        Play
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onSlow} aria-label="Play the sentence slowly">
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

  return (
    <div className="space-y-5">
      {instruction && <p className="text-sm font-medium text-muted-foreground">{instruction}</p>}
      {audio && !answered && <ListenButtons {...audio} />}
      {sentence && !answered && <ClozeSentence sentence={sentence} />}
      {en && !answered && <p className="text-[15px] text-muted-foreground">{en}</p>}

      {answered ? (
        children
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim() && !disabled) onSubmit(value, hinted);
          }}
        >
          <div className="flex items-center gap-2">
            <Input
              autoFocus
              lang="fr"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Type the missing word…"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="The missing word"
              className="h-11 text-base"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setHinted(true)}
              disabled={hinted}
              aria-label="Show a hint"
            >
              <Lightbulb className="h-4 w-4" aria-hidden="true" />
              Hint
            </Button>
          </div>
          {hinted && (
            <p className="font-mono text-sm tracking-wide text-muted-foreground" aria-live="polite">
              {hint}
              <span className="ml-2 font-sans text-xs">(a correct answer after a hint keeps the card in its box)</span>
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={onDontKnow} disabled={disabled}>
              I don&apos;t know
            </Button>
            <Button type="submit" disabled={disabled || !value.trim()}>
              Check
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
