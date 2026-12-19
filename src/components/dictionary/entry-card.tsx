"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { BookmarkCheck, BookmarkPlus, ChevronDown, Sparkles, Table2, Volume2 } from "lucide-react";
import {
  createAiEntry,
  explainInSentence,
  generateEntryExtras,
  markDictionaryWord,
  undoNotebookSave,
  type DictionaryEntryView,
  type DictionaryLookup,
  type MarkKind,
  type NotebookUndo,
} from "@/lib/actions/dictionary";
import { useAccess, useFeatureLocked } from "@/components/access-context";
import { MembersOnlyNote } from "@/components/members-only-note";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dropdown, DropdownClose, DropdownContent, DropdownTrigger, dropdownItemVariants } from "@/components/ui/dropdown";
import { CEFR_CHIP_CLASSES, type CefrLevel } from "@/lib/cefr";
import { canUse } from "@/lib/access/features";
import { extrasPolicy } from "@/lib/dictionary/extras-policy";
import { audioCredit } from "@/lib/dictionary/rank";
import type { DictAiExtras } from "@/lib/dictionary/types";
import { cn } from "@/lib/utils";
import { userErrorMessage } from "@/lib/user-error";
import { canOfferCreate, MARK_LABELS, markChoices, type DictSourceAttr, type MarkEvent } from "./selection";
import { playRecording } from "./pronounce";

const VISIBLE_SENSES = 3;
const POS_NAMES: Record<string, string> = {
  noun: "noun", verb: "verb", adj: "adjective", adv: "adverb", pron: "pronoun", prep: "preposition", conj: "conjunction",
  det: "determiner", article: "article", intj: "interjection", num: "numeral", phrase: "phrase", prep_phrase: "phrase",
  contraction: "contraction", particle: "particle",
};
const GENDER_NAMES: Record<string, string> = { m: "masculine", f: "feminine", mf: "masculine or feminine" };

/** Entries already asked for extras in this tab, so remounts do not call the model twice. */
const requestedExtras = new Set<string>();

export function EntryCard({
  lookup,
  word,
  sentence,
  attr,
  onLookup,
  onConjugate,
  onMarked,
  onCreated,
}: {
  lookup: DictionaryLookup;
  /** The text the learner selected or typed, as shown. */
  word: string;
  /** The block the selection came from; null for typed look-ups. */
  sentence: string | null;
  attr: DictSourceAttr;
  onLookup: (word: string) => void;
  onConjugate: (infinitive: string, surface: string) => void;
  onMarked: (lemma: string, kind: MarkEvent) => void;
  onCreated: (lookup: DictionaryLookup) => void;
}) {
  const access = useAccess();
  if (lookup.entries.length === 0) {
    return <NotFound word={word} canCreate={canOfferCreate({ access, via: lookup.via, fromText: sentence !== null, word })} onCreated={onCreated} />;
  }
  return (
    <div className="space-y-3 text-sm">
      {lookup.surface && (
        <p className="text-xs text-muted-foreground">
          “{lookup.query}” appears in {lookup.surface.questionCount.toLocaleString()} TCF question
          {lookup.surface.questionCount === 1 ? "" : "s"} · first seen {lookup.surface.firstLevel}
        </p>
      )}
      {lookup.via === "gloss" && <p className="text-xs text-muted-foreground">French words for “{lookup.query}”</p>}
      {lookup.entries.map((entry, i) => (
        <div key={entry.id} className={cn(i > 0 && "border-t border-border/60 pt-3")}>
          <EntryBlock
            entry={entry}
            word={word}
            sentence={i === 0 ? sentence : null}
            attr={attr}
            compact={lookup.via === "gloss"}
            autoExtras={i === 0 && lookup.via === "form"}
            onLookup={onLookup}
            onConjugate={onConjugate}
            onMarked={onMarked}
          />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Source: Wiktionary (CC BY-SA)</p>
    </div>
  );
}

function EntryBlock({
  entry,
  word,
  sentence,
  attr,
  compact,
  autoExtras,
  onLookup,
  onConjugate,
  onMarked,
}: {
  entry: DictionaryEntryView;
  word: string;
  sentence: string | null;
  attr: DictSourceAttr;
  compact: boolean;
  /** Only the top entry generates missing extras by itself: one AI call per look-up at most. */
  autoExtras: boolean;
  onLookup: (word: string) => void;
  onConjugate: (infinitive: string, surface: string) => void;
  onMarked: (lemma: string, kind: MarkEvent) => void;
}) {
  const access = useAccess();
  const [extras, setExtras] = useState<DictAiExtras | null>(entry.aiExtras);
  const [extrasLoading, setExtrasLoading] = useState(false);
  const [showAllSenses, setShowAllSenses] = useState(false);
  const [inSentence, setInSentence] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inNotebook, setInNotebook] = useState(Boolean(entry.inNotebook));
  const [marked, setMarked] = useState<MarkKind | null>(entry.inNotebook ? "save" : null);
  const [saved, setSaved] = useState<{ lemma: string; undo: NotebookUndo } | null>(null);
  const [isExplaining, startExplain] = useTransition();
  const [isMarking, startMark] = useTransition();
  const policy = extrasPolicy(access, { aiExtras: extras, source: entry.source });
  const started = useRef(false);

  useEffect(() => {
    if (!autoExtras || policy !== "generate" || started.current || requestedExtras.has(entry.id)) return;
    started.current = true;
    requestedExtras.add(entry.id);
    setExtrasLoading(true);
    generateEntryExtras(entry.id)
      .then((x) => setExtras(x))
      .catch(() => requestedExtras.delete(entry.id))
      .finally(() => setExtrasLoading(false));
  }, [autoExtras, entry.id, policy]);

  const level = (entry.tcfFirstLevel ?? null) as CefrLevel | null;
  const senses = showAllSenses ? entry.senses : entry.senses.slice(0, VISIBLE_SENSES);
  const synonyms = [...new Set([...(extras?.synonyms ?? []), ...entry.synonyms])].slice(0, 6);
  const locked = useFeatureLocked("notebook");
  const choices = markChoices(attr, { notebookLocked: locked });
  // Where Add to notebook is the only mark (reader, typed look-up), guests see it locked with a note.
  const notebookLocked = locked && choices.length === 1 && choices[0] === "save";
  const audio = entry.audio[0];

  function mark(kind: MarkKind) {
    if (!attr.source && kind !== "save") return;
    if (kind === "save" && inNotebook) return;
    setError(null);
    startMark(async () => {
      try {
        const { lemma, undo } = await markDictionaryWord({ entryId: entry.id, surface: word, sentenceContext: sentence ?? "", source: attr.source, kind });
        if (kind === "save") setInNotebook(true);
        setMarked(kind);
        setSaved(kind === "save" && undo ? { lemma, undo } : null);
        onMarked(lemma, kind);
      } catch (err) {
        setError(userErrorMessage(err, "Couldn't mark this word. Try again."));
      }
    });
  }

  function undoSave() {
    if (!saved) return;
    setError(null);
    startMark(async () => {
      try {
        await undoNotebookSave(saved.undo);
        setInNotebook(false);
        setMarked(null);
        setSaved(null);
        onMarked(saved.lemma, "unsave");
      } catch (err) {
        setError(userErrorMessage(err, "Couldn't undo. Try again."));
      }
    });
  }

  function explain() {
    if (!sentence) return;
    setError(null);
    startExplain(async () => {
      try {
        setInSentence(await explainInSentence(word, sentence));
      } catch (err) {
        setError(userErrorMessage(err, "Couldn't explain this sentence. Try again."));
      }
    });
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-base font-semibold text-foreground">{entry.lemma}</span>
            {entry.ipa && <span className="font-serif text-xs text-muted-foreground">{entry.ipa}</span>}
            {audio && (
              <button
                type="button"
                onClick={() => playRecording(audio.url, entry.lemma)}
                aria-label={`Play ${entry.lemma}`}
                className="inline-flex h-7 w-7 items-center justify-center self-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {entry.matchedAs[0] && entry.matchedAs[0] !== "dictionary form" && entry.matchedAs[0] !== "form" && (
            <p className="mt-0.5 text-xs text-foreground">
              <span className="font-medium">{word}</span> = {entry.matchedAs[0]}
            </p>
          )}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {POS_NAMES[entry.pos] ?? entry.pos}
            {entry.gender && GENDER_NAMES[entry.gender] ? ` · ${GENDER_NAMES[entry.gender]}` : ""}
            {level && <Chip className={cn("ring-0 py-0 text-xs", CEFR_CHIP_CLASSES[level])}>TCF · {level}</Chip>}
          </p>
        </div>
        {choices.length > 0 && (
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <MarkMenu choices={choices} inNotebook={inNotebook} marked={marked} pending={isMarking || notebookLocked} onMark={mark} />
            {saved && (
              <button
                type="button"
                onClick={undoSave}
                disabled={isMarking}
                className="rounded px-1 py-0.5 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
      {notebookLocked && <MembersOnlyNote feature="notebook" />}
      {error && <p className="text-xs text-danger">{error}</p>}

      <ol className="space-y-1">
        {senses.map((s, i) => (
          <li key={i} className="flex gap-2 text-foreground">
            <span className="w-4 shrink-0 text-right text-xs text-subtle-foreground">{i + 1}.</span>
            <span>
              {s.gloss}
              {s.tags.length > 0 && <span className="ml-1 text-xs text-muted-foreground">({s.tags.slice(0, 2).join(", ")})</span>}
            </span>
          </li>
        ))}
      </ol>
      {entry.senses.length > VISIBLE_SENSES && (
        <button
          type="button"
          onClick={() => setShowAllSenses((v) => !v)}
          className="rounded py-0.5 text-xs text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          {showAllSenses ? "Fewer senses" : `${entry.senses.length - VISIBLE_SENSES} more senses`}
        </button>
      )}

      {!compact && (
        <>
          {extrasLoading && <p className="text-xs text-muted-foreground">Adding examples…</p>}
          {extras && extras.examples.length > 0 && (
            <Section label="Examples">
              <ul className="space-y-1">
                {extras.examples.map((x, i) => (
                  <li key={i}>
                    <span className="italic text-foreground">{x.fr}</span>
                    {x.en && <span className="block text-xs text-muted-foreground">{x.en}</span>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {extras && extras.collocations.length > 0 && (
            <Section label="Phrases">
              <ul className="space-y-0.5">
                {extras.collocations.map((x, i) => (
                  <li key={i} className="text-foreground">
                    {x.fr}
                    {x.en && <span className="text-xs text-muted-foreground"> — {x.en}</span>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {entry.source === "ai" && <p className="text-xs text-muted-foreground">AI-written entry</p>}
        </>
      )}

      {synonyms.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Synonyms</span>
          {synonyms.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onLookup(s)}
              className="rounded px-0.5 text-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {sentence && canUse(access, "ai") === true && (
        <Section label="In this sentence">
          {inSentence && <p className="text-foreground">{inSentence}</p>}
          {!inSentence && (
            <button
              type="button"
              onClick={explain}
              disabled={isExplaining}
              className="inline-flex items-center gap-1 rounded py-0.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
            >
              <Sparkles className={cn("h-3 w-3", isExplaining && "animate-pulse")} aria-hidden="true" />
              Explain in this sentence
            </button>
          )}
        </Section>
      )}

      {entry.isVerb && (
        <div className="pt-0.5">
          <Button size="sm" variant="outline" onClick={() => onConjugate(entry.lemma, word)}>
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            Conjugation
          </Button>
        </div>
      )}

      {audio && (
        <p className="text-xs text-muted-foreground">
          Audio:{" "}
          <a href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(audio.file)}`} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
            {audioCredit(audio.file)}
          </a>
          {audioCredit(audio.file) !== "Wikimedia Commons" && " · Wikimedia Commons"}
        </p>
      )}
    </div>
  );
}

function MarkMenu({
  choices,
  inNotebook,
  marked,
  pending,
  onMark,
}: {
  choices: MarkKind[];
  inNotebook: boolean;
  marked: MarkKind | null;
  pending: boolean;
  onMark: (kind: MarkKind) => void;
}) {
  const [primary, ...rest] = choices;
  const primaryDone = primary === "save" ? inNotebook : marked === primary;
  const softTone = primaryDone || marked !== null;
  return (
    <div className="flex items-center">
      <Button
        size="sm"
        variant={softTone ? "soft" : "default"}
        disabled={pending || primaryDone}
        onClick={() => onMark(primary)}
        className={cn(
          rest.length > 0 && "rounded-r-none",
          primaryDone && !pending && "cursor-default disabled:opacity-100",
        )}
      >
        {primaryDone ? (
          <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {marked && marked !== "save"
          ? `Marked · ${MARK_LABELS[marked]}`
          : primaryDone && primary === "save"
            ? "In notebook"
            : MARK_LABELS[primary]}
      </Button>
      {rest.length > 0 && (
        <Dropdown>
          <DropdownTrigger asChild>
            <Button
              size="sm"
              variant={softTone ? "soft" : "default"}
              disabled={pending}
              aria-label="More ways to mark"
              className={cn(
                "rounded-l-none border-l px-2",
                softTone ? "border-accent/20" : "border-primary-foreground/25",
              )}
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </DropdownTrigger>
          <DropdownContent align="end" className="z-[70] w-44 p-1">
            {rest.map((kind) => (
              <DropdownClose key={kind} asChild>
                <button type="button" onClick={() => onMark(kind)} className={dropdownItemVariants({ active: marked === kind })}>
                  {MARK_LABELS[kind]}
                </button>
              </DropdownClose>
            ))}
          </DropdownContent>
        </Dropdown>
      )}
    </div>
  );
}

function NotFound({ word, canCreate, onCreated }: { word: string; canCreate: boolean; onCreated: (lookup: DictionaryLookup) => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 text-sm">
      <p className="text-foreground">
        <span className="font-semibold">{word}</span> is not in the dictionary yet.
      </p>
      {canCreate && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                onCreated(await createAiEntry(word));
              } catch (err) {
                setError(userErrorMessage(err, "Couldn't create an entry. Try again."));
              }
            })
          }
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {pending ? "Writing an entry…" : "Create entry"}
        </Button>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-semibold text-accent">{label}</div>
      {children}
    </div>
  );
}
