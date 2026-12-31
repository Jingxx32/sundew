"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Sparkles, Pencil, Check, X } from "lucide-react";
import type { SpeakingPrompt, SpeakingScript, SessionScores } from "@/lib/db/schema";
import {
  createScript,
  generateScript,
  updateScript,
  startScriptSession,
  finishScriptSession,
} from "@/lib/actions/speaking";
import { splitSentences } from "@/lib/speaking/sentences";
import { Button } from "@/components/ui/button";
import { MembersOnlyNote } from "@/components/members-only-note";
import { useFeatureLocked } from "@/components/access-context";
import { userErrorMessage } from "@/lib/user-error";
import { SentenceRow, type SentenceResult } from "./sentence-row";

type Props = { prompt: SpeakingPrompt; initialScript: SpeakingScript | null };

const CARD = "mt-6 rounded-[20px] border border-border bg-surface shadow-card";

/** The learner's script as one list of sentences to record; editing swaps the list for a text box. */
export function ScriptWorkbench({ prompt, initialScript }: Props) {
  const [script, setScript] = useState(initialScript);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialScript?.content ?? "");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<number, SentenceResult>>({});
  const [finalScores, setFinalScores] = useState<SessionScores | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const sessionRequest = useRef<Promise<string> | null>(null);
  // Without AI (a guest): no generated scripts and no scoring; recording plays back locally.
  const aiLocked = useFeatureLocked("ai");

  const sentences = useMemo(() => (script ? splitSentences(script.content) : []), [script]);
  const scoredCount = Object.keys(results).length;

  function resetRun() {
    sessionRequest.current = null;
    setSessionId(null);
    setResults({});
    setFinalScores(null);
  }

  /** The run the next recording belongs to; the first recording starts it. */
  function ensureSession(): Promise<string> {
    sessionRequest.current ??= startScriptSession(prompt.id).then(
      (id) => {
        setResults({});
        setFinalScores(null);
        setSessionId(id);
        return id;
      },
      (err) => {
        sessionRequest.current = null;
        throw err;
      },
    );
    return sessionRequest.current;
  }

  function handleGenerate() {
    setError(null);
    startTransition(async () => {
      try {
        const s = await generateScript(prompt.id);
        setScript(s);
        setDraft(s.content);
        setEditing(false);
        resetRun();
      } catch (err) {
        unstable_rethrow(err);
        setError(userErrorMessage(err, "Couldn't generate a script right now. Try again."));
      }
    });
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      try {
        if (script) {
          await updateScript(script.id, draft);
          setScript({ ...script, content: draft.trim() });
        } else {
          setScript(await createScript(prompt.id, draft));
        }
      } catch (err) {
        unstable_rethrow(err);
        setError(userErrorMessage(err, "Couldn't save the script. Try again."));
        return;
      }
      setEditing(false);
      resetRun();
    });
  }

  function handleFinish() {
    if (!sessionId) return;
    setError(null);
    startTransition(async () => {
      try {
        setFinalScores(await finishScriptSession(sessionId));
        setSessionId(null);
        sessionRequest.current = null;
      } catch (err) {
        unstable_rethrow(err);
        setError(userErrorMessage(err, "Couldn't save this practice. Try again."));
      }
    });
  }

  function cancelEdit() {
    setDraft(script?.content ?? "");
    setEditing(false);
    setError(null);
  }

  const errorLine = error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>;

  if (editing) {
    return (
      <section className={`${CARD} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Your script</h2>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" className="text-sm" onClick={cancelEdit} disabled={isPending}>
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
            </Button>
            <Button size="sm" className="text-sm" onClick={handleSave} disabled={isPending || !draft.trim()}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" /> {isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
        <textarea
          lang="fr"
          aria-label="Your French speaking script"
          placeholder="Écrivez votre script en français…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={16}
          className="mt-4 w-full resize-y rounded-xl border border-border bg-surface px-4 py-3 text-[17px] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        />
        {errorLine}
      </section>
    );
  }

  if (!script) {
    return (
      <section className={`${CARD} px-6 py-10 text-center`}>
        <p className="mb-5 text-[15px] text-muted-foreground">
          {aiLocked
            ? "Write a short script in French, then record it line by line."
            : "Start from a script, then record it line by line."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={handleGenerate} disabled={isPending || aiLocked} variant={aiLocked ? "soft" : "default"}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {isPending ? "Generating…" : "Generate script"}
          </Button>
          <Button onClick={() => setEditing(true)} disabled={isPending} variant={aiLocked ? "default" : "soft"}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Write my own script
          </Button>
        </div>
        {aiLocked && <MembersOnlyNote feature="ai" className="mt-4 justify-center" />}
        {errorLine}
      </section>
    );
  }

  return (
    <section className={CARD}>
      <div className="px-5 pt-5 sm:px-6 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Your script</h2>
          <div className="-mr-2 flex items-center gap-1">
            <Button size="sm" variant="ghost" className="text-sm text-muted-foreground" onClick={() => setEditing(true)} disabled={isPending}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-sm text-muted-foreground"
              onClick={handleGenerate}
              disabled={isPending || aiLocked}
              title={aiLocked ? "AI features are for members" : "Write a new script"}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="max-sm:sr-only">{isPending ? "Working…" : "Regenerate"}</span>
            </Button>
          </div>
        </div>
        <p className="mt-1 text-[15px] text-muted-foreground">
          {aiLocked
            ? "Record a sentence and play it back. Scoring is an AI feature."
            : "Record a sentence to get its score, then tap a word for its sounds."}
        </p>
        {aiLocked && <MembersOnlyNote feature="ai" className="mt-1" />}

        {finalScores && (
          <div className="mt-4 rounded-xl bg-accent-soft px-4 py-3.5">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-5">
              {(
                [
                  ["Overall", finalScores.overall],
                  ["Accuracy", finalScores.accuracy],
                  ["Fluency", finalScores.fluency],
                  ["Completeness", finalScores.completeness],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-xl font-bold tabular-nums text-accent">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2.5 text-sm text-muted-foreground">Saved. Record any sentence to start again.</p>
          </div>
        )}
      </div>

      <ol className="mt-3 divide-y divide-border">
        {sentences.map((sentence, i) => (
          <SentenceRow
            key={`${script.id}-${i}-${sentence}`}
            index={i}
            sentence={sentence}
            ensureSession={aiLocked ? null : ensureSession}
            result={results[i] ?? null}
            onResult={(r) => setResults((prev) => ({ ...prev, [i]: r }))}
          />
        ))}
      </ol>

      {errorLine && <div className="px-5 pb-4 sm:px-6">{errorLine}</div>}

      {/* Left-aligned: the pet rests in the bottom right corner. */}
      {sessionId && (
        <div className="sticky bottom-0 flex items-center gap-3.5 rounded-b-[20px] border-t border-border bg-surface px-5 py-3.5 sm:px-6">
          <Button onClick={handleFinish} disabled={isPending || scoredCount === 0}>
            {isPending ? "Saving…" : "Finish"}
          </Button>
          <span className="text-[15px] tabular-nums text-muted-foreground">
            {scoredCount} of {sentences.length} recorded
          </span>
        </div>
      )}
    </section>
  );
}
