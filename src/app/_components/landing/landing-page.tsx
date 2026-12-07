import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SundewLogo } from "@/components/sundew-logo";
import { Button } from "@/components/ui/button";
import { DemoQuestion } from "../demo-question";
import { SOURCE_URL, type LandingViewer } from "./content";
import { LandingHero } from "./landing-hero";

export function LandingPage({ viewer }: { viewer: LandingViewer }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border/80 bg-surface">
        <div className="mx-auto flex h-14 max-w-[980px] items-center justify-between px-5 sm:px-8">
          <Link
            href="/"
            aria-label="Sundew home"
            className="flex rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <SundewLogo priority className="text-xl lg:text-2xl" />
          </Link>
          <nav aria-label="Landing" className="flex items-center gap-4 text-sm text-muted-foreground">
            {viewer === "guest" ? (
              <>
                <Link href="/login" className="hover:text-foreground">Sign in</Link>
                <Button asChild>
                  <Link href="/today">Continue the demo</Link>
                </Button>
              </>
            ) : (
              <Button asChild variant="outline">
                <Link href="/login">Sign in</Link>
              </Button>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <LandingHero viewer={viewer} />

        <section id="try-demo" className="mx-auto max-w-[980px] scroll-mt-6 px-5 pb-20 sm:px-8">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Try a question</h2>
            <p className="text-xs text-muted-foreground">Written for this demo, not taken from an official exam.</p>
          </div>
          <DemoQuestion />
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-[980px] flex-col gap-3 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>TCF is a trademark of France Éducation international. Sundew is not affiliated with FEI.</p>
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 font-medium hover:text-foreground"
          >
            Source on GitHub
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
