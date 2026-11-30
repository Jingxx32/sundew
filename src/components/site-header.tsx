import { Suspense } from "react";
import Link from "next/link";
import { SundewLogo } from "@/components/sundew-logo";
import { MeMenu, MobileMenu, SkillTabs, ToolsMenu, type HeaderAccount } from "@/components/site-header-menus";
import type { Access } from "@/lib/access/features";

/**
 * Desktop (lg+): logo · Listening Reading Writing Speaking · Tools ▾ Me ▾.
 * Below lg: logo + ☰ on the first row, the four skill tabs always visible on the second.
 * (One row needs ~840px once guests see two Preview badges, so tablets get the two-row form.)
 * Its height is `--site-header-height` (globals.css), shared with the anchor offset.
 * Shared by the main pages and the focused TCF drill / exam / retry pages.
 */
export function SiteHeader({ account, access }: { account: HeaderAccount; access: Access }) {
  return (
    <header className="sticky top-0 z-40 flex h-[var(--site-header-height)] flex-col border-b border-border/80 bg-surface">
      <div className="flex h-14 shrink-0 items-center gap-6 px-4 lg:h-auto lg:flex-1 lg:px-6">
        <Link
          href="/today"
          aria-label="Sundew home"
          className="flex shrink-0 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <SundewLogo priority className="text-xl lg:text-2xl" />
        </Link>
        {/* SkillTabs reads ?skill= (TCF pages), so it sits in its own Suspense boundary. */}
        <Suspense fallback={<div className="hidden lg:flex" />}>
          <SkillTabs access={access} variant="desktop" className="hidden lg:flex" />
        </Suspense>
        <div className="ml-auto hidden items-center gap-1 lg:flex">
          <ToolsMenu access={access} />
          <MeMenu account={account} access={access} />
        </div>
        <MobileMenu account={account} access={access} className="ml-auto lg:hidden" />
      </div>
      <Suspense fallback={<div className="min-h-0 flex-1 border-t border-border/60 lg:hidden" />}>
        <SkillTabs access={access} variant="mobile" className="min-h-0 flex-1 border-t border-border/60 lg:hidden" />
      </Suspense>
    </header>
  );
}
