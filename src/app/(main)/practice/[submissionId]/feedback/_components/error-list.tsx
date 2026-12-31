import type { ErrorRecord } from "@/lib/db/schema";
import { batchGetRules } from "@/lib/actions/errors";
import { locateErrorSpan } from "@/lib/feedback/error-span";
import { currentLeaf, type RepeatedMistake } from "@/lib/feedback/repeated-mistakes";
import { extractSentence } from "@/lib/text";
import { ErrorCard, type ErrorSnippet } from "./error-card";

type Props = {
  contentFr: string;
  /** In the order they appear in the essay; #error-N links use this index. */
  errors: ErrorRecord[];
  repeated: RepeatedMistake[];
};

function snippetOf(contentFr: string, error: ErrorRecord): ErrorSnippet {
  const span = locateErrorSpan(contentFr, error.original, error.spanStart, error.spanEnd, error.triggerContext);
  if (!span) return { before: "", text: error.original, after: "" };
  const { sentence, errorStart, errorEnd } = extractSentence(contentFr, span.start, span.end);
  return {
    before: sentence.slice(0, errorStart).trimStart(),
    text: sentence.slice(errorStart, errorEnd),
    after: sentence.slice(errorEnd).trimEnd(),
  };
}

/** The essay's errors, one card each, top to bottom as they appear in the text. */
export async function ErrorList({ contentFr, errors, repeated }: Props) {
  if (errors.length === 0) {
    return (
      <div className="space-y-1 rounded-2xl border border-success/20 bg-success-soft p-6 text-center">
        <p className="text-sm font-medium text-success">Clean run!</p>
        <p className="text-xs text-muted-foreground">No errors found. Keep writing!</p>
      </div>
    );
  }

  const ruleIds = [...new Set(errors.map((e) => e.ruleId).filter(Boolean) as string[])];
  const ruleMap = await batchGetRules(ruleIds);

  // A slip made twice in this essay is flagged once, on its first card.
  const repeatOf = new Map<string, RepeatedMistake>();
  for (const item of repeated) {
    const first = errors.find((e) => currentLeaf(e.subcategory) === item.subcategory);
    if (first) repeatOf.set(first.id, item);
  }

  return (
    <section aria-labelledby="errors-title" className="space-y-3">
      <h2 id="errors-title" className="text-sm font-semibold tabular-nums">
        {errors.length} {errors.length === 1 ? "error" : "errors"}
      </h2>
      {errors.map((error, index) => (
        <ErrorCard
          key={error.id}
          error={error}
          index={index}
          snippet={snippetOf(contentFr, error)}
          rule={error.ruleId ? (ruleMap.get(error.ruleId) ?? null) : null}
          repeat={repeatOf.get(error.id) ?? null}
        />
      ))}
    </section>
  );
}
