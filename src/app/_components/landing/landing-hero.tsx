import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LandingViewer } from "./content";
import { GuestCta } from "./guest-cta";

export function LandingHero({ viewer }: { viewer: LandingViewer }) {
  return (
    <section className="mx-auto max-w-[980px] px-5 pb-14 pt-16 sm:px-8 sm:pt-24">
      <h1 className="text-[40px] leading-[1.05] tracking-[-0.025em] sm:text-[60px]">
        Prepare for your <br className="hidden sm:block" />
        French test.
      </h1>
      <p className="mt-5 text-[17px] leading-relaxed text-muted-foreground">
        TCF Canada listening, reading, writing and speaking.
      </p>
      <div className="mt-8 flex flex-wrap items-start gap-3">
        <GuestCta viewer={viewer} />
        <Button asChild size="lg" variant="outline">
          <a href="#try-demo">
            Try a question
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </a>
        </Button>
      </div>
    </section>
  );
}
