"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { setDailyWords } from "@/lib/actions/settings";
import { Button } from "@/components/ui/button";
import { isValidDailyWords, MAX_DAILY_WORDS, type DailyWordLimits } from "@/lib/vocabulary/daily-plan";

const inputClasses = "h-10 w-32 rounded-[var(--radius-field)] border border-border bg-surface px-3 text-base tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 sm:text-[15px]";

export function DailyWordsEditor({ initial, timeZone }: { initial: DailyWordLimits; timeZone: string }) {
  const [newPerDay, setNewPerDay] = useState(String(initial.newPerDay));
  const [totalPerDay, setTotalPerDay] = useState(String(initial.totalPerDay));
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSave() {
    setSaved(false);
    const limits = { newPerDay: Number(newPerDay || NaN), totalPerDay: Number(totalPerDay || NaN) };
    if (!isValidDailyWords(limits)) {
      setError(`Use up to ${MAX_DAILY_WORDS.newPerDay} new words and ${MAX_DAILY_WORDS.totalPerDay} in total, with the total at least as high as the new words.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        await setDailyWords(limits);
        setSaved(true);
      } catch {
        setError("The daily words could not be saved. Try again.");
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">New words a day
          <input type="number" inputMode="numeric" min={0} max={MAX_DAILY_WORDS.newPerDay} value={newPerDay} onChange={(event) => { setNewPerDay(event.target.value); setSaved(false); }} className={inputClasses} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">Most words a day, new and old
          <input type="number" inputMode="numeric" min={1} max={MAX_DAILY_WORDS.totalPerDay} value={totalPerDay} onChange={(event) => { setTotalPerDay(event.target.value); setSaved(false); }} className={inputClasses} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} disabled={pending} size="sm">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <Check className="h-4 w-4" /> : null}
          {saved && !pending ? "Saved" : "Save daily words"}
        </Button>
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        A day starts at midnight in your time zone ({timeZone}), set under Study goal. Words studied on the site count too, but the site&apos;s own review pages do not stop at the limit.
      </p>
    </div>
  );
}
