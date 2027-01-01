import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";

const CHATS = [
  { label: "Mock exam", ask: "Let's take a full TCF Canada speaking mock exam with Sundew." },
  ...[1, 2, 3].map((tache) => ({ label: `Tâche ${tache}`, ask: `Let's practise TCF Canada speaking, Tâche ${tache}, with Sundew.` })),
];

/** A new Claude chat with the request filled in. The prefill (`q`) is best effort, so the strip also says what to ask. */
const chatHref = (ask: string) => `https://claude.ai/new?q=${encodeURIComponent(ask)}`;

/** Untimed practice in a Claude chat. Only for the user the connector acts for (`hasConnector`). */
export function ClaudePracticeStrip() {
  return (
    <section
      aria-label="Practise with Claude"
      className="flex flex-col gap-4 rounded-[18px] border border-border bg-surface px-6 py-5 sm:px-7 md:flex-row md:items-center md:justify-between"
    >
      <div className="min-w-0">
        <h2 className="text-[15px] font-bold">Practise with Claude</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">
          Open a chat and ask to practise TCF speaking with Sundew. No timer; you get an estimated mark, saved here with your corrections.
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2.5">
        {CHATS.map(({ label, ask }) => (
          <Button key={label} asChild variant="soft">
            <a href={chatHref(ask)} target="_blank" rel="noreferrer">
              {label}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">(opens Claude in a new tab)</span>
            </a>
          </Button>
        ))}
      </div>
    </section>
  );
}
