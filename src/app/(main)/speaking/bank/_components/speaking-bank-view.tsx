"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Languages,
  Mic,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { openSpeakingBankPrompt, type SpeakingBankItem, type SpeakingBankSetItem } from "@/lib/actions/tcf-speaking";
import {
  SPEAKING_CATEGORIES,
  SPEAKING_TAGS,
  speakingCategory,
  speakingTag,
  type SpeakingBankTache,
} from "@/lib/tcf-speaking/constants";
import { formatMonth } from "@/lib/tcf-writing/constants";
import { userErrorMessage } from "@/lib/user-error";
import type { TcfAccess } from "@/lib/access/tcf-scope";

type Tab = "t2" | "t3" | "sets";
type Recency = "all" | "3m" | "6m";
type SortBy = "recent" | "frequent";

const PAGE_SIZE = 30;

function monthCutoff(months: string[], back: number): string | null {
  if (months.length === 0) return null;
  const newest = months[0]; // "YYYY-MM"
  const [y, m] = newest.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - (back - 1), 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function PromptCard({
  item,
  canUseAi,
  showEnglishAll,
  openingId,
  onOpenLab,
}: {
  item: SpeakingBankItem;
  canUseAi: boolean;
  showEnglishAll: boolean;
  openingId: string | null;
  onOpenLab: (id: string) => void;
}) {
  const [localShowEn, setLocalShowEn] = useState(false);
  const showEn = showEnglishAll || localShowEn;
  const cat = speakingCategory(item.tache, item.scenario?.category);
  const tag = speakingTag(item.tache, item.scenario?.tag);
  const busy = openingId === item.id;

  return (
    <article className="rounded-[20px] border border-border bg-surface p-5 shadow-card transition-colors hover:border-border-strong sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-1.5">
          {cat && (
            <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-medium text-foreground">
              {cat.label}
            </span>
          )}
          {tag && (
            <span className="rounded-full border border-border px-2.5 py-0.5">
              {tag.label}
            </span>
          )}
          {item.scenario?.title && (
            <span className="text-muted-foreground">· {item.scenario.title}</span>
          )}
        </div>
        <div className="flex items-center gap-2 tabular-nums">
          {item.practicedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Practiced {item.practicedCount}×
            </span>
          )}
          <span
            title={`Seen in: ${item.monthsSeen.join(", ")}`}
            className="rounded-full bg-surface-muted px-2.5 py-0.5 font-medium text-foreground"
          >
            {item.timesSeen}× · {formatMonth(item.lastSeen)}
          </span>
        </div>
      </div>

      <p lang="fr" className="mt-3.5 text-[15.5px] leading-relaxed text-foreground">
        {item.promptFr}
      </p>

      {showEn && item.translationEn && (
        <p className="mt-2.5 rounded-xl bg-surface-muted/70 px-3.5 py-2.5 text-sm leading-relaxed text-muted-foreground">
          {item.translationEn}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
        <div>
          {item.translationEn && !showEnglishAll && (
            <button
              type="button"
              onClick={() => setLocalShowEn((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              {localShowEn ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {localShowEn ? "Hide English" : "English translation"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="soft"
            size="sm"
            disabled={busy}
            onClick={() => onOpenLab(item.id)}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? "Opening…" : "Pronunciation lab"}
          </Button>

          {item.tache === 2 && canUseAi && (
            <Button asChild size="sm">
              <Link href={`/speaking/task-2?task=${item.id}`}>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Simulate Tâche 2
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function SpeakingBankView({
  scope,
  canUseAi,
  initialTab,
  tache2,
  tache3,
  sets,
}: {
  scope: TcfAccess;
  canUseAi: boolean;
  initialTab: Tab;
  tache2: SpeakingBankItem[];
  tache3: SpeakingBankItem[];
  sets: SpeakingBankSetItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [category, setCategory] = useState<string>("all");
  const [tag, setTag] = useState<string>("all");
  const [recency, setRecency] = useState<Recency>("all");
  const [sortBy, setSortBy] = useState<SortBy>("recent");
  const [query, setQuery] = useState("");
  const [showEnglishAll, setShowEnglishAll] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [setMonth, setSetMonth] = useState<string>("all");
  const [openSetIds, setOpenSetIds] = useState<Set<string>>(() => new Set(sets.slice(0, 2).map((s) => s.id)));
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const activeTache: SpeakingBankTache = tab === "t3" ? 3 : 2;
  const activeItems = tab === "t3" ? tache3 : tache2;

  const allMonths = useMemo(() => {
    const m = new Set<string>();
    for (const item of activeItems) m.add(item.lastSeen);
    return [...m].sort().reverse();
  }, [activeItems]);

  const cutoff3 = useMemo(() => monthCutoff(allMonths, 3), [allMonths]);
  const cutoff6 = useMemo(() => monthCutoff(allMonths, 6), [allMonths]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cutoff = recency === "3m" ? cutoff3 : recency === "6m" ? cutoff6 : null;

    const list = activeItems.filter((item) => {
      if (category !== "all" && item.scenario?.category !== category) return false;
      if (tag !== "all" && item.scenario?.tag !== tag) return false;
      if (cutoff && item.lastSeen < cutoff) return false;
      if (q) {
        const hay = `${item.promptFr} ${item.translationEn ?? ""} ${item.scenario?.title ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "frequent") {
      return [...list].sort((a, b) => b.timesSeen - a.timesSeen || b.lastSeen.localeCompare(a.lastSeen));
    }
    return list;
  }, [activeItems, category, tag, recency, cutoff3, cutoff6, query, sortBy]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activeItems) {
      const c = item.scenario?.category;
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return counts;
  }, [activeItems]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activeItems) {
      if (category !== "all" && item.scenario?.category !== category) continue;
      const t = item.scenario?.tag;
      if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return counts;
  }, [activeItems, category]);

  const setMonths = useMemo(() => [...new Set(sets.map((s) => s.month))].sort().reverse(), [sets]);
  const filteredSets = useMemo(
    () => (setMonth === "all" ? sets : sets.filter((s) => s.month === setMonth)),
    [sets, setMonth],
  );

  function switchTab(next: Tab) {
    setTab(next);
    setCategory("all");
    setTag("all");
    setVisibleCount(PAGE_SIZE);
    setError("");
  }

  async function handleOpenLab(taskId: string) {
    setOpeningId(taskId);
    setError("");
    try {
      const { promptId } = await openSpeakingBankPrompt(taskId);
      router.push(`/speaking/${promptId}/script`);
    } catch (e) {
      setError(userErrorMessage(e, "Could not open prompt"));
      setOpeningId(null);
    }
  }

  function toggleSet(id: string) {
    setOpenSetIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="mt-8">
      {scope === "sample" && (
        <div className="mb-6 rounded-2xl border border-border bg-surface-muted/70 px-5 py-3.5 text-sm text-muted-foreground">
          Guest preview · Showing prompts from the 2 free exam sets. Sign in as a member to browse all OPAL speaking prompts and sets.
        </div>
      )}

      {/* Top mode tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div role="tablist" aria-label="Speaking bank sections" className="flex flex-wrap gap-2">
          {(
            [
              ["t2", `Tâche 2`, tache2.length],
              ["t3", `Tâche 3`, tache3.length],
              ["sets", `Exam sets`, sets.length],
            ] as const
          ).map(([id, label, count]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => switchTab(id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-foreground text-background"
                    : "bg-surface-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
                <span className={`tabular-nums text-xs ${active ? "opacity-80" : "opacity-70"}`}>{count}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowEnglishAll((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
            showEnglishAll
              ? "border-accent bg-accent/10 text-accent"
              : "border-border bg-surface text-muted-foreground hover:text-foreground"
          }`}
        >
          <Languages className="h-3.5 w-3.5" aria-hidden="true" />
          {showEnglishAll ? "English shown" : "Show all English"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-danger/30 bg-danger/5 px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}

      {tab !== "sets" ? (
        <div className="mt-6">
          {/* Search + Recency + Sort */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder={`Search Tâche ${activeTache} prompts, topics, or English…`}
                className="w-full rounded-xl border border-border bg-surface py-2 pl-10 pr-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-border bg-surface p-0.5 text-xs">
                {(
                  [
                    ["all", "All dates"],
                    ["3m", "Last 3m"],
                    ["6m", "Last 6m"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setRecency(val);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                      recency === val ? "bg-surface-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-xl border border-border bg-surface p-0.5 text-xs">
                {(
                  [
                    ["recent", "Newest"],
                    ["frequent", "Most frequent"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSortBy(val)}
                    className={`rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                      sortBy === val ? "bg-surface-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Category filter pills */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCategory("all");
                setTag("all");
                setVisibleCount(PAGE_SIZE);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                category === "all"
                  ? "bg-accent text-white"
                  : "border border-border bg-surface text-muted-foreground hover:text-foreground"
              }`}
            >
              All categories ({activeItems.length})
            </button>
            {SPEAKING_CATEGORIES[activeTache].map((cat) => {
              const n = categoryCounts.get(cat.code) ?? 0;
              if (n === 0) return null;
              const active = category === cat.code;
              return (
                <button
                  key={cat.code}
                  type="button"
                  title={cat.hint}
                  onClick={() => {
                    setCategory(active ? "all" : cat.code);
                    setTag("all");
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-accent text-white"
                      : "border border-border bg-surface text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {cat.label} <span className="tabular-nums opacity-75">({n})</span>
                </button>
              );
            })}
          </div>

          {/* Secondary tag pills (role for T2, question shape for T3) */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">
              {activeTache === 2 ? "Interlocutor:" : "Format:"}
            </span>
            <button
              type="button"
              onClick={() => {
                setTag("all");
                setVisibleCount(PAGE_SIZE);
              }}
              className={`rounded-full px-2.5 py-0.5 text-xs transition-colors ${
                tag === "all"
                  ? "bg-surface-muted font-semibold text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Any
            </button>
            {SPEAKING_TAGS[activeTache].map((t) => {
              const n = tagCounts.get(t.code) ?? 0;
              if (n === 0) return null;
              const active = tag === t.code;
              return (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => {
                    setTag(active ? "all" : t.code);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`rounded-full px-2.5 py-0.5 text-xs transition-colors ${
                    active
                      ? "bg-surface-muted font-semibold text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label} <span className="tabular-nums opacity-75">({n})</span>
                </button>
              );
            })}
          </div>

          {/* Count line */}
          <p className="mt-5 text-xs font-medium text-muted-foreground tabular-nums">
            Showing {Math.min(visibleCount, filtered.length)} of {filtered.length} prompts
          </p>

          {/* Prompt cards */}
          {filtered.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-12 text-center text-sm text-muted-foreground">
              No prompts match these filters.
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {filtered.slice(0, visibleCount).map((item) => (
                <PromptCard
                  key={item.id}
                  item={item}
                  canUseAi={canUseAi}
                  showEnglishAll={showEnglishAll}
                  openingId={openingId}
                  onOpenLab={handleOpenLab}
                />
              ))}
              {visibleCount < filtered.length && (
                <div className="pt-3 text-center">
                  <Button
                    type="button"
                    variant="soft"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  >
                    Load more ({filtered.length - visibleCount} remaining)
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6">
          {/* Month selector for sets */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="speaking-set-month" className="text-xs font-medium text-muted-foreground">
              Month:
            </label>
            <select
              id="speaking-set-month"
              value={setMonth}
              onChange={(e) => setSetMonth(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
            >
              <option value="all">All months ({sets.length} sets)</option>
              {setMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonth(m)} ({sets.filter((s) => s.month === m).length})
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 space-y-3">
            {filteredSets.map((set) => {
              const open = openSetIds.has(set.id);
              return (
                <section key={set.id} className="rounded-[20px] border border-border bg-surface shadow-card">
                  <button
                    type="button"
                    onClick={() => toggleSet(set.id)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left sm:px-6"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {open ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                      <span className="font-semibold text-foreground">
                        {formatMonth(set.month)} · Set {set.number}
                      </span>
                      {set.free && (
                        <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">
                          Free
                        </span>
                      )}
                      {set.monthsSeen.length > 1 && (
                        <span className="text-xs text-muted-foreground">
                          · Seen {set.monthsSeen.length}× ({set.monthsSeen.slice(0, 3).join(", ")}
                          {set.monthsSeen.length > 3 ? "…" : ""})
                        </span>
                      )}
                    </div>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {set.tache2.length} T2 · {set.tache3.length} T3
                    </span>
                  </button>

                  {open && (
                    <div className="grid gap-6 border-t border-border px-5 py-5 sm:px-6 lg:grid-cols-2">
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">
                          Tâche 2 · Interaction
                        </h3>
                        <ol className="mt-3 space-y-3">
                          {set.tache2.map((item, idx) => (
                            <li key={item.id} className="rounded-xl bg-surface-muted/60 p-3.5">
                              <p lang="fr" className="text-sm leading-relaxed text-foreground">
                                <span className="mr-1.5 font-semibold text-muted-foreground tabular-nums">{idx + 1}.</span>
                                {item.promptFr}
                              </p>
                              {showEnglishAll && item.translationEn && (
                                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{item.translationEn}</p>
                              )}
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={openingId === item.id}
                                  onClick={() => handleOpenLab(item.id)}
                                  className="text-xs font-medium text-accent hover:underline"
                                >
                                  {openingId === item.id ? "Opening…" : "Pronunciation lab"}
                                </button>
                                {canUseAi && (
                                  <>
                                    <span className="text-xs text-border">·</span>
                                    <Link
                                      href={`/speaking/task-2?task=${item.id}`}
                                      className="text-xs font-medium text-accent hover:underline"
                                    >
                                      Simulate Tâche 2
                                    </Link>
                                  </>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">
                          Tâche 3 · Point de vue
                        </h3>
                        <ol className="mt-3 space-y-3">
                          {set.tache3.map((item, idx) => (
                            <li key={item.id} className="rounded-xl bg-surface-muted/60 p-3.5">
                              <p lang="fr" className="text-sm leading-relaxed text-foreground">
                                <span className="mr-1.5 font-semibold text-muted-foreground tabular-nums">{idx + 1}.</span>
                                {item.promptFr}
                              </p>
                              {showEnglishAll && item.translationEn && (
                                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{item.translationEn}</p>
                              )}
                              <div className="mt-2.5">
                                <button
                                  type="button"
                                  disabled={openingId === item.id}
                                  onClick={() => handleOpenLab(item.id)}
                                  className="text-xs font-medium text-accent hover:underline"
                                >
                                  {openingId === item.id ? "Opening…" : "Pronunciation lab"}
                                </button>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
