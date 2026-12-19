"use client";

import { useEffect, useMemo, useState } from "react";
import { Volume2, X } from "lucide-react";
import { getConjugationTable, type ConjugationTable } from "@/lib/actions/dictionary";
import { findForm } from "@/lib/dictionary/conjugation-find";
import { speakFrench, useTtsSupported } from "@/hooks/use-speech";
import { cn } from "@/lib/utils";

const MOOD_LABELS: Record<string, string> = { indicatif: "Indicatif", subjonctif: "Subjonctif", conditionnel: "Conditionnel", "impératif": "Impératif" };

/** "que" elides before a vowel: "qu'il", "qu'elles". Subjunctive rows read "que je parle", as in Bescherelle. */
function withQue(pronoun: string, mood: string): string {
  if (mood !== "subjonctif" || !pronoun) return pronoun;
  return /^[aeiouéèêh]/i.test(pronoun) ? `qu'${pronoun}` : `que ${pronoun}`;
}

/** The phrase a row is read as: "j'ai", "il parle" (not "il / elle"), "qu'il parle"; h never elides (je hais). */
function spokenPhrase(pronoun: string, form: string, mood: string): string {
  const first = pronoun.split(" / ")[0];
  if (!first) return form;
  const subject = first === "je" && /^[aeiouyéèêëàâîïôûœ]/i.test(form) ? "j'" : `${first} `;
  return `${withQue(subject, mood)}${form}`;
}

/**
 * Highlights what follows the verb's stem ("dégust|ait"); compound forms keep the participle plain.
 * A reflexive imperative keeps its pronoun plain too: "appel|le|-toi".
 */
function splitEnding(form: string, infinitive: string): [string, string, string] {
  const stem = infinitive.replace(/^(se |s['’])/, "").replace(/(er|ir|re|oir)$/, "");
  const [verb, pronoun = ""] = form.split(/(?=-(?:toi|nous|vous)$)/);
  if (form.includes(" ") || !verb.startsWith(stem) || stem.length === 0) return [form, "", ""];
  return [stem, verb.slice(stem.length), pronoun];
}

export function ConjugationPanel({ infinitive, surface, onClose }: { infinitive: string; surface: string; onClose: () => void }) {
  const [table, setTable] = useState<ConjugationTable | null | undefined>(undefined);
  const [mood, setMood] = useState("indicatif");
  const [commonOnly, setCommonOnly] = useState(false);
  const [endings, setEndings] = useState(false);
  const [failed, setFailed] = useState(false);
  const tts = useTtsSupported();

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
    <div
      role="dialog"
      aria-label={`Conjugation of ${infinitive}`}
      className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[24px] border border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[min(640px,calc(100dvh-2rem))] sm:w-[520px] sm:rounded-2xl sm:pb-0"
    >
      <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <span className="h-1 w-10 rounded-full bg-border" />
      </div>
      <div className="flex items-start justify-between gap-2 border-b border-border/60 p-4">
        <div>
          <div className="flex items-center gap-1.5 text-base font-semibold text-foreground">
            {infinitive}
            {tts && (
              <button
                type="button"
                onClick={() => speakFrench(infinitive)}
                aria-label={`Play ${infinitive}`}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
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
        <button
          type="button"
          onClick={onClose}
          aria-label="Close conjugation"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:h-7 sm:w-7 sm:rounded-md"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {table === undefined && !failed && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
      {failed && <p className="p-4 text-sm text-danger">Couldn&rsquo;t load the conjugation table. Try again.</p>}
      {table === null && <p className="p-4 text-sm text-muted-foreground">No table for this verb.</p>}
      {table && current && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-4 py-2.5">
            {table.moods.map((m) => (
              <button
                key={m.mood}
                type="button"
                aria-pressed={m.mood === mood}
                onClick={() => setMood(m.mood)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                  m.mood === mood ? "bg-accent-soft text-accent" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {MOOD_LABELS[m.mood]}
              </button>
            ))}
            <span className="ml-auto flex gap-1.5">
              <Toggle on={commonOnly} onClick={() => setCommonOnly((v) => !v)}>Common only</Toggle>
              <Toggle on={endings} onClick={() => setEndings((v) => !v)}>Endings</Toggle>
            </span>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 overflow-y-auto overscroll-contain p-4 sm:grid-cols-2">
            {current.tenses
              .filter((t) => !commonOnly || t.common)
              .map((t) => (
                <div key={t.key}>
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    {t.label}
                    {t.common && <span className="rounded bg-surface-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">common</span>}
                  </div>
                  <ul className="space-y-0.5 text-sm">
                    {t.cells.map((c) => {
                      const hit = hits.some((h) => h.mood === mood && h.tense === t.key && h.person === c.person);
                      const [head, tail, after] = endings ? splitEnding(c.form, table.infinitive) : [c.form, "", ""];
                      const pronoun = withQue(c.pronoun, mood);
                      const row = (
                        <>
                          {pronoun && <span className={cn("shrink-0 text-xs italic text-muted-foreground", mood === "subjonctif" ? "w-[4.5rem]" : "w-14")}>{pronoun}</span>}
                          <span className="text-foreground">
                            {head}
                            {tail && <span className="font-semibold text-accent">{tail}</span>}
                            {after}
                          </span>
                        </>
                      );
                      const phrase = spokenPhrase(c.pronoun, c.form, mood);
                      return (
                        <li key={c.person} className={cn("rounded", hit && "bg-accent-soft")}>
                          {tts ? (
                            <button
                              type="button"
                              onClick={() => speakFrench(phrase)}
                              aria-label={`Play ${phrase}`}
                              className="flex w-full items-baseline gap-2 rounded px-1 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                            >
                              {row}
                            </button>
                          ) : (
                            <div className="flex gap-2 px-1">{row}</div>
                          )}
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
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2.5 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
        on ? "border-accent/40 bg-accent-soft text-accent" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
