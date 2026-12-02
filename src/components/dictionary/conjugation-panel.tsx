"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { getConjugationTable, type ConjugationTable } from "@/lib/actions/dictionary";
import { findForm } from "@/lib/dictionary/conjugation-find";
import { cn } from "@/lib/utils";

const MOOD_LABELS: Record<string, string> = { indicatif: "Indicatif", subjonctif: "Subjonctif", conditionnel: "Conditionnel", "impératif": "Impératif" };

/** Highlights what follows the verb's stem ("dégust|ait"); compound forms keep the participle plain. */
function splitEnding(form: string, infinitive: string): [string, string] {
  const stem = infinitive.replace(/(er|ir|re|oir)$/, "");
  const last = form.split(" ").at(-1) ?? form;
  if (form.includes(" ") || !last.startsWith(stem) || stem.length === 0) return [form, ""];
  return [stem, last.slice(stem.length)];
}

export function ConjugationPanel({ infinitive, surface, onClose }: { infinitive: string; surface: string; onClose: () => void }) {
  const [table, setTable] = useState<ConjugationTable | null | undefined>(undefined);
  const [mood, setMood] = useState("indicatif");
  const [commonOnly, setCommonOnly] = useState(false);
  const [endings, setEndings] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    getConjugationTable(infinitive)
      .then((t) => {
        if (!live) return;
        setTable(t);
        const hit = t ? findForm(t, surface)[0] : undefined;
        if (hit) setMood(hit.mood);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [infinitive, surface]);

  const hits = useMemo(() => (table ? findForm(table, surface) : []), [table, surface]);
  const current = table?.moods.find((m) => m.mood === mood);

  return (
    <div role="dialog" aria-label={`Conjugation of ${infinitive}`} className="flex max-h-[min(640px,calc(100dvh-3rem))] w-[440px] flex-col rounded-2xl border border-border bg-surface shadow-xl">
      <div className="flex items-start justify-between gap-2 border-b border-border/60 p-4">
        <div>
          <div className="text-base font-semibold text-foreground">{infinitive}</div>
          {table && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              auxiliary {table.auxiliary} · past participle {table.pastParticiple}
            </p>
          )}
          {hits[0] && (
            <p className="mt-1 text-xs text-foreground">
              <span className="font-medium">{surface}</span> = {hits[0].tense} ({MOOD_LABELS[hits[0].mood] ?? hits[0].mood})
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close conjugation" className="rounded-md text-subtle-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {table === undefined && !failed && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
      {failed && <p className="p-4 text-sm text-danger">Couldn&rsquo;t load the conjugation table. Try again.</p>}
      {table === null && <p className="p-4 text-sm text-muted-foreground">No table for this verb.</p>}
      {table && current && (
        <>
          <div className="flex flex-wrap items-center gap-1 border-b border-border/60 px-4 py-2">
            {table.moods.map((m) => (
              <button
                key={m.mood}
                type="button"
                onClick={() => setMood(m.mood)}
                className={cn("rounded-md px-2 py-1 text-xs font-medium transition-colors", m.mood === mood ? "bg-accent-soft text-accent" : "text-muted-foreground hover:text-foreground")}
              >
                {MOOD_LABELS[m.mood]}
              </button>
            ))}
            <span className="ml-auto flex gap-1">
              <Toggle on={commonOnly} onClick={() => setCommonOnly((v) => !v)}>Common only</Toggle>
              <Toggle on={endings} onClick={() => setEndings((v) => !v)}>Endings</Toggle>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 overflow-y-auto p-4">
            {current.tenses
              .filter((t) => !commonOnly || t.common)
              .map((t) => (
                <div key={t.key}>
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    {t.label}
                    {t.common && <span className="rounded bg-surface-muted px-1 text-[10px] font-medium text-muted-foreground">common</span>}
                  </div>
                  <ul className="space-y-0.5 text-sm">
                    {t.cells.map((c) => {
                      const hit = hits.some((h) => h.mood === mood && h.tense === t.key && h.person === c.person);
                      const [head, tail] = endings ? splitEnding(c.form, table.infinitive) : [c.form, ""];
                      return (
                        <li key={c.person} className={cn("flex gap-2 rounded px-1", hit && "bg-accent-soft")}>
                          {c.pronoun && <span className="w-14 shrink-0 text-xs italic text-muted-foreground">{c.pronoun}</span>}
                          <span className="text-foreground">
                            {head}
                            {tail && <span className="font-semibold text-accent">{tail}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("rounded-md border px-2 py-0.5 text-[11px] transition-colors", on ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-muted-foreground hover:text-foreground")}>
      {children}
    </button>
  );
}
