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
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/filter-chip";
import { PracticeShell } from "@/app/tcf/_components/practice-shell";
import { SpeakingBankSidebar, type BankRecency, type BankSort, type BankTab, type CountedOption } from "./speaking-bank-sidebar";
import { openSpeakingBankPrompt, type SpeakingBankItem, type SpeakingBankSetItem } from "@/lib/actions/tcf-speaking";
import {
  SPEAKING_CATEGORIES,
  SPEAKING_TAGS,
  speakingCategory,
  speakingTag,
  type SpeakingBankTache,
} from "@/lib/tcf-speaking/constants";
import { formatMonth } from "@/lib/tcf-writing/constants";
import { frenchSpacing } from "@/lib/text";
import { userErrorMessage } from "@/lib/user-error";
import type { TcfAccess } from "@/lib/access/tcf-scope";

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
  showCount,
  openingId,
  onOpenLab,
}: {
  item: SpeakingBankItem;
  canUseAi: boolean;
  showEnglishAll: boolean;
  /** Counts come from the source site, so they only show when the list is sorted by them. */
  showCount: boolean;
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
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground">
        <p className="min-w-0 flex-1 truncate">
          {[cat?.label, tag?.label, item.scenario?.title].filter(Boolean).join(" · ")}
        </p>
        <div className="flex shrink-0 items-center gap-2 tabular-nums">
          {item.practicedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Practiced {item.practicedCount}×
            </span>
          )}
          <span title={`Reported in: ${item.monthsSeen.join(", ")}`}>
            {showCount && `${item.timesSeen}× · `}
            {formatMonth(item.lastSeen)}
          </span>
        </div>
      </div>

      <p lang="fr" className="mt-2.5 text-base leading-relaxed text-foreground">
        {frenchSpacing(item.promptFr)}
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
  initialTab: BankTab;
  tache2: SpeakingBankItem[];
  tache3: SpeakingBankItem[];
  sets: SpeakingBankSetItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<BankTab>(initialTab);
  const [category, setCategory] = useState<string>("all");
  const [tag, setTag] = useState<string>("all");
  const [recency, setRecency] = useState<BankRecency>("all");
  const [sortBy, setSortBy] = useState<BankSort>("recent");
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

  // Date and search narrow everything below them, so the sidebar counts follow them too.
  const dateAndSearch = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cutoff = recency === "3m" ? cutoff3 : recency === "6m" ? cutoff6 : null;
    return activeItems.filter((item) => {
      if (cutoff && item.lastSeen < cutoff) return false;
      if (q) {
        const hay = `${item.promptFr} ${item.translationEn ?? ""} ${item.scenario?.title ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeItems, recency, cutoff3, cutoff6, query]);

  const filtered = useMemo(() => {
    const list = dateAndSearch.filter((item) => {
      if (category !== "all" && item.scenario?.category !== category) return false;
      if (tag !== "all" && item.scenario?.tag !== tag) return false;
      return true;
    });

    if (sortBy === "frequent") {
      return [...list].sort((a, b) => b.timesSeen - a.timesSeen || b.lastSeen.localeCompare(a.lastSeen));
    }
    return list;
  }, [dateAndSearch, category, tag, sortBy]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of dateAndSearch) {
      const c = item.scenario?.category;
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return counts;
  }, [dateAndSearch]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of dateAndSearch) {
      if (category !== "all" && item.scenario?.category !== category) continue;
      const t = item.scenario?.tag;
      if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return counts;
  }, [dateAndSearch, category]);

  const setMonths = useMemo(() => [...new Set(sets.map((s) => s.month))].sort().reverse(), [sets]);
  const filteredSets = useMemo(
    () => (setMonth === "all" ? sets : sets.filter((s) => s.month === setMonth)),
    [sets, setMonth],
  );

  const categoryOptions: CountedOption[] = SPEAKING_CATEGORIES[activeTache]
    .map((c) => ({ code: c.code, label: c.label, hint: c.hint, count: categoryCounts.get(c.code) ?? 0 }))
    .filter((c) => c.count > 0 || c.code === category);
  const tagOptions: CountedOption[] = SPEAKING_TAGS[activeTache]
    .map((t) => ({ code: t.code, label: t.label, count: tagCounts.get(t.code) ?? 0 }))
    .filter((t) => t.count > 0 || t.code === tag);
  const monthOptions: CountedOption[] = setMonths.map((m) => ({
    code: m,
    label: formatMonth(m),
    count: sets.filter((s) => s.month === m).length,
  }));
  const activeCategory = categoryOptions.find((c) => c.code === category);
  const activeTag = tagOptions.find((t) => t.code === tag);
  const tagLabel = activeTache === 2 ? "Interlocutor" : "Format";
  const narrowed = category !== "all" || tag !== "all" || recency !== "all" || query.trim() !== "";

  function switchTab(next: BankTab) {
    setTab(next);
    setCategory("all");
    setTag("all");
    setVisibleCount(PAGE_SIZE);
    setError("");
  }

  function chooseCategory(code: string) {
    setCategory(code);
    setTag("all");
    setVisibleCount(PAGE_SIZE);
  }

  function chooseTag(code: string) {
    setTag(code);
    setVisibleCount(PAGE_SIZE);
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

  const heading =
    tab === "sets"
      ? `Exam sets · ${sets.length} sets`
      : `Tâche ${activeTache} · ${activeItems.length} prompts`;

  return (
    <PracticeShell
      sidebar={
        <SpeakingBankSidebar
          tab={tab}
          counts={{ t2: tache2.length, t3: tache3.length, sets: sets.length }}
          onTab={switchTab}
          query={query}
          onQuery={(q) => {
            setQuery(q);
            setVisibleCount(PAGE_SIZE);
          }}
          sortBy={sortBy}
          onSort={setSortBy}
          recency={recency}
          onRecency={(r) => {
            setRecency(r);
            setVisibleCount(PAGE_SIZE);
          }}
          tagLabel={tagLabel}
          tags={tagOptions}
          tagTotal={category === "all" ? dateAndSearch.length : (categoryCounts.get(category) ?? 0)}
          tag={tag}
          onTag={chooseTag}
          categories={categoryOptions}
          categoryTotal={dateAndSearch.length}
          category={category}
          onCategory={chooseCategory}
          months={monthOptions}
          monthTotal={sets.length}
          month={setMonth}
          onMonth={setSetMonth}
        />
      }
    >
      {scope === "sample" && (
        <div className="mb-5 rounded-2xl border border-border bg-surface-muted/70 px-5 py-3.5 text-sm text-muted-foreground">
          Guest preview · Showing prompts from the 2 free exam sets. Sign in as a member to browse all speaking prompts and sets.
        </div>
      )}

      {error && (
        <p role="alert" className="mb-5 rounded-xl border border-danger/30 bg-danger/5 px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tabular-nums">{heading}</h2>
        <button
          type="button"
          onClick={() => setShowEnglishAll((v) => !v)}
          aria-pressed={showEnglishAll}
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

      {tab !== "sets" ? (
        <>
          {narrowed && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {activeCategory && (
                <FilterChip active onClick={() => chooseCategory("all")} aria-label={`Remove filter ${activeCategory.label}`}>
                  <span className="inline-flex items-center gap-1">
                    {activeCategory.label}
                    <X className="h-3 w-3" aria-hidden="true" />
                  </span>
                </FilterChip>
              )}
              {activeTag && (
                <FilterChip active onClick={() => chooseTag("all")} aria-label={`Remove filter ${activeTag.label}`}>
                  <span className="inline-flex items-center gap-1">
                    {activeTag.label}
                    <X className="h-3 w-3" aria-hidden="true" />
                  </span>
                </FilterChip>
              )}
              {recency !== "all" && (
                <FilterChip
                  active
                  onClick={() => {
                    setRecency("all");
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-label={`Remove filter ${recency === "3m" ? "Last 3 months" : "Last 6 months"}`}
                >
                  <span className="inline-flex items-center gap-1">
                    {recency === "3m" ? "Last 3 months" : "Last 6 months"}
                    <X className="h-3 w-3" aria-hidden="true" />
                  </span>
                </FilterChip>
              )}
              <span className="ml-1 text-xs tabular-nums text-muted-foreground first:ml-0">
                {filtered.length} of {activeItems.length}
              </span>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-12 text-center text-sm text-muted-foreground">
              No prompts match these filters.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {filtered.slice(0, visibleCount).map((item) => (
                <PromptCard
                  key={item.id}
                  item={item}
                  canUseAi={canUseAi}
                  showEnglishAll={showEnglishAll}
                  showCount={sortBy === "frequent"}
                  openingId={openingId}
                  onOpenLab={handleOpenLab}
                />
              ))}
              {visibleCount < filtered.length && (
                <div className="pt-3 text-center">
                  <Button type="button" variant="soft" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
                    Load more ({filtered.length - visibleCount} remaining)
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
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
                          · Also reported in{" "}
                          {set.monthsSeen.filter((m) => m !== set.month).slice(0, 3).map(formatMonth).join(", ")}
                          {set.monthsSeen.length > 4 ? "…" : ""}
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
                                {frenchSpacing(item.promptFr)}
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
                                {frenchSpacing(item.promptFr)}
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
      )}
    </PracticeShell>
  );
}
