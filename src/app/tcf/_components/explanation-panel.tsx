"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

import { stripVerdictSection } from "@/lib/tcf/parse-explanation";
import { frenchSpacing } from "@/lib/text";

/**
 * Renders one question's hand-written explanation (see
 * docs/architecture/tcf.md).
 *
 * The markdown is authored by hand and contains conjugation tables, so GFM is
 * required — without remark-gfm a table renders as a row of pipes. Styling is
 * an explicit component map rather than a typography plugin, to stay consistent
 * with the surrounding Transcript panel and avoid a new Tailwind dependency.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
// The drill/exam pages carry an <h1> with no <h2> in between, so this panel's
// own headings start at h2 to avoid skipping a level.
const MARKDOWN_COMPONENTS = {
  h1: ({ children }: any) => (
    <h2 className="mt-4 text-[15.5px] font-semibold text-foreground first:mt-0">{children}</h2>
  ),
  h2: ({ children }: any) => (
    <h3 className="mt-4 text-[15px] font-semibold text-foreground first:mt-0">{children}</h3>
  ),
  h3: ({ children }: any) => (
    <h4 className="mt-3 text-[15px] font-medium text-foreground">{children}</h4>
  ),
  p: ({ children }: any) => <p className="my-2.5">{children}</p>,
  ul: ({ children }: any) => <ul className="my-2.5 list-disc space-y-1.5 pl-5">{children}</ul>,
  ol: ({ children }: any) => <ol className="my-2.5 list-decimal space-y-1.5 pl-5">{children}</ol>,
  blockquote: ({ children }: any) => (
    <blockquote className="my-2.5 border-l-2 border-accent/40 pl-3.5 text-muted-foreground">
      {children}
    </blockquote>
  ),
  code: ({ children }: any) => (
    <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[13.5px]">
      {children}
    </code>
  ),
  table: ({ children }: any) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }: any) => (
    <th className="border border-border bg-surface-muted px-2.5 py-1.5 text-left font-semibold">
      {children}
    </th>
  ),
  td: ({ children }: any) => (
    <td className="border border-border px-2.5 py-1.5 align-top">{children}</td>
  ),
  hr: () => <hr className="my-4 border-border/60" />,
  // Links are deliberately flattened to plain text because explanation bodies are prose,
  // not link collections. The link destination is therefore dropped.
  a: ({ children }: any) => <span>{children}</span>,
  // Model output goes through this renderer; never let markdown make the browser fetch an image URL.
  img: ({ alt }: any) => (alt ? <span>{alt}</span> : null),
} satisfies Components;
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The shared markdown renderer for explanation prose, also used by the tutor panel. */
export function TcfMarkdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
      {frenchSpacing(children)}
    </ReactMarkdown>
  );
}

export function ExplanationPanel({ markdown }: { markdown: string }) {
  // The verdict section is rendered as a verdict bar and per-option lines by the
  // runners; printing it again here would duplicate every line.
  const prose = stripVerdictSection(markdown);
  if (!prose.trim()) return null;

  return (
    <div className="rounded-xl border border-border bg-surface px-5 py-4">
      <p className="mb-2 text-xs font-semibold text-muted-foreground">
        Explanation
      </p>
      <div className="text-[15.5px] leading-[1.7] text-foreground">
        <TcfMarkdown>{prose}</TcfMarkdown>
      </div>
    </div>
  );
}
