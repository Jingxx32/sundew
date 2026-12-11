import { Loader2 } from "lucide-react";

/** Shown while due cards are built; the first review of new words waits for their English. */
export default function Loading() {
  return (
    <div className="mx-auto flex max-w-2xl items-center justify-center gap-2 px-5 py-24 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      Preparing your cards…
    </div>
  );
}
