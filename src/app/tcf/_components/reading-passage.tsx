"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import { reflowPassage } from "@/lib/tcf/reflow-passage";
import { frenchSpacing } from "@/lib/text";
import { cn } from "@/lib/utils";

/* eslint-disable @typescript-eslint/no-explicit-any */
const TRANSLATION_COMPONENTS = {
  p: ({ children }: any) => <p className="my-2.5 first:mt-0 last:mb-0">{children}</p>,
  blockquote: ({ children }: any) => (
    <blockquote className="my-3 border-l-2 border-accent/40 pl-4 text-foreground">
      {children}
    </blockquote>
  ),
  strong: ({ children }: any) => <strong className="font-semibold text-foreground">{children}</strong>,
  h3: ({ children }: any) => (
    <h3 className="mt-3 text-[15px] font-semibold text-foreground first:mt-0">{children}</h3>
  ),
  ul: ({ children }: any) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  a: ({ children }: any) => <span>{children}</span>,
} as Components;
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * A reading document. The stored text carries one line per line of the source
 * image, so it is reflowed into paragraphs rather than rendered verbatim.
 *
 * When `translationEn` is passed (practice mode only; omitted in timed mock exams),
 * renders a Français / English tab bar matching the listening transcript panel.
 */
export function ReadingPassage({
  passage,
  translationEn,
}: {
  passage: string;
  translationEn?: string | null;
}) {
  const [tab, setTab] = useState<"fr" | "en">("fr");

  const frenchBody = (
    <article lang="fr" className="reading-prose px-5 py-4 md:px-7 md:py-6">
      {reflowPassage(passage).map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line">{frenchSpacing(paragraph)}</p>
      ))}
    </article>
  );

  if (!translationEn) {
    return (
      <div className="rounded-[18px] border border-border bg-surface">
        {frenchBody}
      </div>
    );
  }

  const tabClass = (active: boolean) =>
    cn(
      "flex items-center gap-2 px-3.5 py-3 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50",
      active ? "text-foreground shadow-[inset_0_-2px_0_var(--foreground)]" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <section className="overflow-hidden rounded-[18px] border border-border bg-surface" aria-label="Reading passage">
      <div className="flex items-center border-b border-border pl-3 pr-2">
        <div className="flex gap-1" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "fr"} onClick={() => setTab("fr")} className={tabClass(tab === "fr")}>
            Français
          </button>
          <button type="button" role="tab" aria-selected={tab === "en"} onClick={() => setTab("en")} className={tabClass(tab === "en")}>
            English
          </button>
        </div>
      </div>

      {tab === "fr" ? (
        frenchBody
      ) : (
        <div lang="en" data-dict-source="none" className="reading-prose px-5 py-4 md:px-7 md:py-6">
          <ReactMarkdown components={TRANSLATION_COMPONENTS}>{translationEn}</ReactMarkdown>
        </div>
      )}
    </section>
  );
}
