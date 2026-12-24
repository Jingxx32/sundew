"use client";

import { useMemo, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { ArrowRight, Check, CheckCheck, ChevronDown, ChevronUp, Headphones, BookOpen, RotateCcw, Search, Volume2 } from "lucide-react";
import type { CefrLevel } from "@/lib/cefr";
import type { VocabDeckStatus } from "@/lib/db/schema";
import {
  batchMarkDeckWordsKnown,
  setDeckWordStatus,
  type DeckPackSummary,
  type DeckWordRow,
} from "@/lib/actions/vocab-decks";
import { formatPosBadge } from "@/lib/vocabulary/deck-card";
import { noStages, wordStage } from "@/lib/vocabulary/deck-progress";
import { playRecording } from "@/components/dictionary/pronounce";
import { speakFrench } from "@/hooks/use-speech";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { WordMap } from "./word-map";

function pronounceWord(word: Pick<DeckWordRow, "audioUrl" | "lemma">) {
  if (word.audioUrl) playRecording(word.audioUrl, word.lemma);
  else speakFrench(word.lemma);
}

const STATUS_BADGE: Record<VocabDeckStatus | "new", { label: string; className: string }> = {
  new: { label: "New", className: "bg-surface-muted text-muted-foreground" },
  learning: { label: "Learning", className: "bg-accent-soft text-accent" },
  known: { label: "Known", className: "bg-success-soft text-success" },
  mastered: { label: "Mastered", className: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/20" },
};

export function LevelDeckBrowser({
  level,
  initialPacks,
  initialWords,
}: {
  level: CefrLevel;
  initialPacks: DeckPackSummary[];
  initialWords: DeckWordRow[];
}) {
  const slug = level.toLowerCase();
  const [view, setView] = useState<"packs" | "words">("packs");
  const [words, setWords] = useState<DeckWordRow[]>(initialWords);
  const [expandedPack, setExpandedPack] = useState<number | null>(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "new" | VocabDeckStatus>("all");
  const [skillFilter, setSkillFilter] = useState<"all" | "listening" | "reading">("all");
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [isPending, startTransition] = useTransition();

  // Recompute pack summaries live when user toggles status / batch marks known
  const packs = useMemo(() => {
    const map = new Map<number, DeckPackSummary>();
    for (const p of initialPacks) {
      map.set(p.packNumber, {
        ...p,
        known: 0,
        learning: 0,
        mastered: 0,
        due: 0,
        newCount: 0,
      });
    }
    const nowIso = new Date().toISOString();
    for (const w of words) {
      const p = map.get(w.packNumber);
      if (!p) continue;
      if (w.status === "known") p.known++;
      else if (w.status === "learning") p.learning++;
      else if (w.status === "mastered") p.mastered++;
      else p.newCount++;
      if (w.dueAt && w.dueAt <= nowIso) p.due++;
    }
    return [...map.values()];
  }, [initialPacks, words]);

  const stages = useMemo(() => {
    const counts = noStages();
    for (const { status, ...w } of words) if (status) counts[wordStage({ ...w, status })]++;
    return counts;
  }, [words]);

  const wordsByPack = useMemo(() => {
    const map = new Map<number, DeckWordRow[]>();
    for (const w of words) {
      const list = map.get(w.packNumber) ?? [];
      list.push(w);
      map.set(w.packNumber, list);
    }
    return map;
  }, [words]);

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return words.filter((w) => {
      if (statusFilter === "new" && w.status !== null) return false;
      if (statusFilter !== "all" && statusFilter !== "new" && w.status !== statusFilter) return false;
      if (skillFilter === "listening" && w.listeningCount <= w.readingCount) return false;
      if (skillFilter === "reading" && w.readingCount <= w.listeningCount) return false;
      if (q) {
        return (
          w.lemma.toLowerCase().includes(q) ||
          w.primaryGloss.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [words, search, statusFilter, skillFilter]);

  function handleStatusChange(deckEntryId: string, nextStatus: VocabDeckStatus | "new") {
    const nowIso = new Date().toISOString();
    setWords((prev) =>
      prev.map((w) =>
        w.deckEntryId === deckEntryId
          ? {
              ...w,
              status: nextStatus === "new" ? null : nextStatus,
              dueAt: nextStatus === "learning" ? nowIso : null,
              reviewCount: nextStatus === "new" ? 0 : w.reviewCount,
              intervalDays: 0,
            }
          : w,
      ),
    );
    startTransition(async () => {
      await setDeckWordStatus({ deckEntryId, status: nextStatus });
    });
  }

  function openPack(packNumber: number) {
    // The pack has to be on the page before it can be scrolled to.
    flushSync(() => {
      setView("packs");
      setExpandedPack(packNumber);
    });
    const header = document.getElementById(`pack-${packNumber}`);
    header?.scrollIntoView({ block: "start" });
    header?.focus({ preventScroll: true });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleBatchKnown(packNumber: number) {
    const packWords = wordsByPack.get(packNumber) ?? [];
    const targetIds = packWords
      .filter((w) => selectedIds.has(w.deckEntryId) && w.status !== "known")
      .map((w) => w.deckEntryId);
    if (targetIds.length === 0) return;

    const targetSet = new Set(targetIds);
    setWords((prev) =>
      prev.map((w) =>
        targetSet.has(w.deckEntryId)
          ? { ...w, status: "known", dueAt: null }
          : w,
      ),
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of targetIds) next.delete(id);
      return next;
    });

    startTransition(async () => {
      await batchMarkDeckWordsKnown(targetIds);
    });
  }

  function selectAllNewInPack(packNumber: number) {
    const packWords = wordsByPack.get(packNumber) ?? [];
    const newIds = packWords.filter((w) => w.status === null).map((w) => w.deckEntryId);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = newIds.every((id) => next.has(id));
      for (const id of newIds) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <WordMap level={level} packs={packs} stages={stages} total={words.length} onOpenPack={openPack} />

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-border bg-surface p-1 shadow-card">
          <button
            type="button"
            onClick={() => setView("packs")}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
              view === "packs"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Packs ({packs.length})
          </button>
          <button
            type="button"
            onClick={() => setView("words")}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
              view === "words"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            All words ({words.length.toLocaleString()})
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Tip: Expand a pack to quickly check off words you already know before studying.
        </p>
      </div>

      {view === "packs" ? (
        <div className="space-y-3">
          {packs.map((pack) => {
            const isOpen = expandedPack === pack.packNumber;
            const packWords = wordsByPack.get(pack.packNumber) ?? [];
            const selectedInPack = packWords.filter(
              (w) => selectedIds.has(w.deckEntryId) && w.status !== "known",
            ).length;

            return (
              <div
                key={pack.packNumber}
                className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
                  <button
                    id={`pack-${pack.packNumber}`}
                    type="button"
                    onClick={() => setExpandedPack(isOpen ? null : pack.packNumber)}
                    aria-expanded={isOpen}
                    className="scroll-mt-6 flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-sm font-bold text-foreground tabular-nums">
                      #{pack.packNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-foreground">
                          Pack {pack.packNumber}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          Words {pack.rankStart}–{pack.rankEnd}
                        </span>
                        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                          · {pack.total - pack.newCount}/{pack.total} started
                        </span>
                        {pack.due > 0 && (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent tabular-nums">
                            {pack.due} due
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-sm text-muted-foreground" lang="fr">
                        {pack.sampleWords.join(", ")}…
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    {pack.due > 0 && (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/vocabulary/decks/${slug}/study?mode=review&pack=${pack.packNumber}`}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Review
                        </Link>
                      </Button>
                    )}
                    {pack.newCount > 0 ? (
                      <Button asChild size="sm">
                        <Link href={`/vocabulary/decks/${slug}/study?mode=learn&pack=${pack.packNumber}`}>
                          Learn ({pack.newCount})
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-success">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Started
                      </span>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-border bg-surface-muted/30 px-5 py-4 sm:px-6">
                    {/* Quick triage toolbar */}
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => selectAllNewInPack(pack.packNumber)}
                          disabled={pack.newCount === 0}
                        >
                          Toggle all new
                        </Button>
                        {selectedInPack > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleBatchKnown(pack.packNumber)}
                          >
                            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Mark {selectedInPack} as known
                          </Button>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        Check words you already know to skip them in study sessions
                      </span>
                    </div>

                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                      {packWords.map((w) => {
                        const badge = STATUS_BADGE[w.status ?? "new"];
                        const isChecked = selectedIds.has(w.deckEntryId);
                        return (
                          <div
                            key={w.deckEntryId}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <input
                                type="checkbox"
                                checked={isChecked || w.status === "known"}
                                disabled={w.status === "known"}
                                onChange={() => toggleSelect(w.deckEntryId)}
                                aria-label={`Select ${w.lemma} as already known`}
                                className="h-4 w-4 rounded border-border accent-primary"
                              />
                              <button
                                type="button"
                                onClick={() => pronounceWord(w)}
                                aria-label={`Pronounce ${w.lemma}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                              >
                                <Volume2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline gap-2">
                                  <span className="font-semibold text-foreground" lang="fr">
                                    {w.lemma}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {formatPosBadge(w.pos, w.gender)}
                                  </span>
                                  {w.inUserLookups && (
                                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                      In lookups
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-sm text-muted-foreground">
                                  {w.primaryGloss || "—"}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5">
                              <span
                                className="hidden items-center gap-2 text-xs text-muted-foreground tabular-nums sm:inline-flex"
                                title={`TCF Listening: ${w.listeningCount} questions · Reading: ${w.readingCount} questions`}
                              >
                                <span className="inline-flex items-center gap-1">
                                  <Headphones className="h-3 w-3" aria-hidden="true" />
                                  {w.listeningCount}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                                  {w.readingCount}
                                </span>
                              </span>
                              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", badge.className)}>
                                {badge.label}
                              </span>
                              {w.status === "known" ? (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(w.deckEntryId, "learning")}
                                  className="rounded px-2 py-1 text-xs font-medium text-muted-foreground underline-offset-2 hover:bg-surface-muted hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                                >
                                  Learn
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(w.deckEntryId, "known")}
                                  className="rounded px-2 py-1 text-xs font-medium text-muted-foreground underline-offset-2 hover:bg-surface-muted hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                                >
                                  Known
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* All words browser */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search words in this level"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search French word or English meaning…"
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "new", "learning", "known", "mastered"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                    statusFilter === st
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "listening", "reading"] as const).map((sk) => (
                <button
                  key={sk}
                  type="button"
                  aria-pressed={skillFilter === sk}
                  onClick={() => setSkillFilter(sk)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                    skillFilter === sk
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  {sk === "all" ? "All skills" : `${sk}-heavy`}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
            {filteredWords.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-muted-foreground">
                No words match your current filters.
              </div>
            ) : (
              filteredWords.slice(0, visibleLimit).map((w) => {
                const badge = STATUS_BADGE[w.status ?? "new"];
                return (
                  <div
                    key={w.deckEntryId}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                        #{w.rank}
                      </span>
                      <button
                        type="button"
                        onClick={() => pronounceWord(w)}
                        aria-label={`Pronounce ${w.lemma}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                      >
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-semibold text-foreground" lang="fr">
                            {w.lemma}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {formatPosBadge(w.pos, w.gender)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            · Pack {w.packNumber}
                          </span>
                          {w.inUserLookups && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              In lookups
                            </span>
                          )}
                        </div>
                        <p className="truncate text-sm text-muted-foreground">
                          {w.primaryGloss || "—"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="hidden items-center gap-2 text-xs text-muted-foreground tabular-nums sm:inline-flex">
                        <span className="inline-flex items-center gap-1" title="TCF Listening questions">
                          <Headphones className="h-3 w-3" aria-hidden="true" />
                          {w.listeningCount}
                        </span>
                        <span className="inline-flex items-center gap-1" title="TCF Reading questions">
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          {w.readingCount}
                        </span>
                      </span>
                      <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", badge.className)}>
                        {badge.label}
                      </span>
                      {w.status === "known" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleStatusChange(w.deckEntryId, "learning")}
                        >
                          Study
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleStatusChange(w.deckEntryId, "known")}
                        >
                          Known
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {filteredWords.length > visibleLimit && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVisibleLimit((n) => n + 100)}
              >
                Show more ({filteredWords.length - visibleLimit} remaining)
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
