import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuickWriteButton } from "./quick-write-button";

/** Free writing, kept to one row below the exam cards so Quick start stays the one primary action. */
export function WriteYourOwnStrip() {
  return (
    <section
      aria-label="Write your own"
      className="flex flex-col gap-4 rounded-[18px] border border-border bg-surface px-6 py-5 sm:px-7 md:flex-row md:items-center md:justify-between"
    >
      <div className="min-w-0">
        <h2 className="text-[15px] font-bold">Write your own</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">
          A quick prompt built around your recent blind spots, or a task anchored to something you read.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-start gap-2.5 md:max-w-[22rem]">
        <QuickWriteButton compact />
        <Button asChild variant="soft">
          <Link href="/library">
            Open Library
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
