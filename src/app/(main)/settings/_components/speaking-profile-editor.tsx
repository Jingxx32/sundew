"use client";

import { useState, useTransition } from "react";
import { setSpeakingProfile } from "@/lib/actions/settings";
import { Button } from "@/components/ui/button";

type Props = { initialValue: string };

export function SpeakingProfileEditor({ initialValue }: Props) {
  const [value, setValue] = useState(initialValue);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    setSaved(false);
    setError(false);
    startTransition(async () => {
      try {
        await setSpeakingProfile(value.trim());
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      } catch {
        setError(true);
      }
    });
  }

  return (
    <div className="space-y-3">
      <textarea
        aria-label="Speaking profile"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={8}
        placeholder="Votre métier, votre ville, votre famille, pourquoi le Canada, vos loisirs… (français ou chinois)"
        className="w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base leading-relaxed placeholder:text-subtle-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:text-[15px]"
      />
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          onClick={handleSave}
          disabled={isPending || value.trim() === initialValue.trim()}
        >
          {isPending ? "Saving…" : "Save profile"}
        </Button>
        {saved && <span className="text-xs text-success">Saved</span>}
        {error && <span role="alert" className="text-xs text-danger">Couldn&apos;t save profile. Try again.</span>}
      </div>
    </div>
  );
}
