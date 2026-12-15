"use client";

import { useMemo, useState, useTransition } from "react";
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

export function ScriptWorkbench({ prompt, initialScript }: Props) {
  const [script, setScript] = useState(initialScript);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initialScript?.content ?? "");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<number, SentenceResult>>({});
  const [finalScores, setFinalScores] = useState<SessionScores | null>(null);
  const [isPending, startTransition] = useTransition();
  // Without AI (a guest): no generated scripts and no scoring; recording plays back locally.
  const aiLocked = useFeatureLocked("ai");
  const [practicing, setPracticing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const sentences = useMemo(() => (script ? splitSentences(script.content) : []), [script]);

  function handleGenerate() {
    startTransition(async () => {
      const s = await generateScript(prompt.id);
      setScript(s);
      setDraft(s.content);
      setSessionId(null);
      setResults({});
      setFinalScores(null);
    });
  }

  function handleSaveEdit() {
    setSaveError(null);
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
        setSaveError(userErrorMessage(err, "Couldn't save the script. Try again."));
        return;
      }
      setEditing(false);
      setPracticing(false);
      setSessionId(null);
      setResults({});
      setFinalScores(null);
    });
  }

  function handleStart() {
    if (aiLocked) {
      setPracticing(true);
      return;
    }
    startTransition(async () => {
      setFinalScores(null);
      setResults({});
      setSessionId(await startScriptSession(prompt.id));
    });
  }

  function handleFinish() {
    startTransition(async () => {
      if (!sessionId) return;
      setFinalScores(await finishScriptSession(sessionId));
      setSessionId(null);
    });
  }

  const scriptEditor = (
    <>
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={16}
        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-accent/40 resize-y"
      />
      {saveError && <p className="mt-2 text-xs text-danger">{saveError}</p>}
    </>
  );

  if (!script) {
    if (editing) {
      return (
        <section className="rounded-2xl bg-surface shadow-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-medium text-sm">Your script</h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setEditing(false);
                  setDraft("");
                  setSaveError(null);
                }}
                disabled={isPending}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
              >
                <X className="h-3 w-3" /> Cancel
              </button>
              <Button size="sm" onClick={handleSaveEdit} disabled={isPending || !draft.trim()}>
                <Check className="h-3.5 w-3.5 mr-1" /> Save
              </Button>
            </div>
          </div>
          {scriptEditor}
        </section>
      );
    }
    return (
      <div className="rounded-2xl bg-surface shadow-card p-10 text-center">
        <p className="text-sm text-muted-foreground mb-5">
          {aiLocked
            ? "Write a short script in French, then record it line by line."
            : "Generate a reference script from your speaking profile, then practice it line by line."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={handleGenerate} disabled={isPending || aiLocked} variant={aiLocked ? "soft" : "default"}>
            <Sparkles className="h-4 w-4 mr-2" />
            {isPending ? "Generating…" : "Generate script"}
          </Button>
          <Button onClick={() => setEditing(true)} disabled={isPending} variant={aiLocked ? "default" : "soft"}>
            <Pencil className="h-4 w-4 mr-2" />
            Write my own script
          </Button>
        </div>
        {aiLocked && <MembersOnlyNote feature="ai" className="mt-4 justify-center" />}
      </div>
    );
  }

  const scoredCount = Object.keys(results).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Script panel */}
      <section className="rounded-2xl bg-surface shadow-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-medium text-sm">Reference script</h2>
          <div className="flex items-center gap-2">
            {editing ? (
              <Button size="sm" onClick={handleSaveEdit} disabled={isPending}>
                <Check className="h-3.5 w-3.5 mr-1" /> Save
              </Button>
            ) : (
              <button
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <Pencil className="h-3 w-3" /> Edit
              </button>
            )}
            <button
              onClick={handleGenerate}
              disabled={isPending || aiLocked}
              title={aiLocked ? "AI features are for members" : undefined}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:hover:text-muted-foreground"
            >
              <Sparkles className="h-3 w-3" /> Regenerate
            </button>
          </div>
        </div>
        {editing ? (
          scriptEditor
        ) : (
          <article className="reading-prose text-[15px] whitespace-pre-wrap">
            {script.content}
          </article>
        )}
      </section>

      {/* Practice panel */}
      <section className="rounded-2xl bg-surface shadow-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-medium text-sm">
            Read-aloud practice
            {sessionId && (
              <span className="ml-2 text-xs text-muted-foreground font-normal">
                {scoredCount}/{sentences.length} scored
              </span>
            )}
          </h2>
          {sessionId ? (
            <Button size="sm" onClick={handleFinish} disabled={isPending || scoredCount === 0}>
              Finish
            </Button>
          ) : (
            !practicing && (
              <Button size="sm" onClick={handleStart} disabled={isPending || sentences.length === 0}>
                Start practice
              </Button>
            )
          )}
        </div>

        {aiLocked && (
          <div className="mb-4 space-y-1">
            <p className="text-sm text-muted-foreground">Record each sentence and play it back. Scoring is an AI feature.</p>
            <MembersOnlyNote feature="ai" />
          </div>
        )}

        {finalScores && (
          <div className="mb-4 rounded-xl bg-accent-soft px-4 py-3 flex gap-6 text-sm">
            {(
              [
                ["Overall", finalScores.overall],
                ["Accuracy", finalScores.accuracy],
                ["Fluency", finalScores.fluency],
                ["Completeness", finalScores.completeness],
              ] as const
            ).map(([label, v]) => (
              <div key={label}>
                <div className="font-mono text-lg text-accent">{v}</div>
                <div className="text-xs text-muted-foreground">{label}</div>
              </div>
            ))}
          </div>
        )}

        <ol className="space-y-3">
          {sentences.map((sentence, i) => (
            <SentenceRow
              key={`${script.id}-${i}-${sentence}`}
              index={i}
              sentence={sentence}
              mode={aiLocked ? "playback" : "score"}
              active={aiLocked ? practicing : sessionId !== null}
              sessionId={sessionId}
              result={results[i] ?? null}
              onResult={(r) => setResults((prev) => ({ ...prev, [i]: r }))}
            />
          ))}
        </ol>
      </section>
    </div>
  );
}
