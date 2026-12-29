"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import { passageBlocks, type PassageBlock } from "@/lib/tcf/reflow-passage";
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

/** Text stays in `p` / `li` elements: the dictionary reads its context sentence from them. */
function PassageBlockView({ block }: { block: PassageBlock }) {
  switch (block.kind) {
    case "heading":
      return <p className="font-semibold">{frenchSpacing(block.text)}</p>;
    case "list":
      return (
        <ul className="mb-[1.25em] list-disc space-y-1 pl-5 last:mb-0">
          {block.items.map((item, index) => (
            <li key={index}>{frenchSpacing(item)}</li>
          ))}
        </ul>
      );
    case "schedule":
      return (
        <div className="mb-[1.25em] grid grid-cols-[5rem_1fr] gap-x-3 last:mb-0">
          <p className="tabular-nums">{block.time}</p>
          <p className="whitespace-pre-line">{frenchSpacing(block.lines.join("\n"))}</p>
        </div>
      );
    case "text":
      return <p className="whitespace-pre-line">{frenchSpacing(block.text)}</p>;
  }
}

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
      {passageBlocks(passage).map((block, index) => (
        <PassageBlockView key={index} block={block} />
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
