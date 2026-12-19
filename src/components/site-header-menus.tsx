"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, LogOut, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { PreviewBadge } from "@/components/preview-badge";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  Dropdown,
  DropdownClose,
  DropdownContent,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
  dropdownItemVariants,
} from "@/components/ui/dropdown";
import { canUse, type Access } from "@/lib/access/features";
import {
  ADMIN_NAVIGATION,
  ME_NAVIGATION,
  SKILL_NAVIGATION,
  TODAY_NAVIGATION,
  TOOLS_NAVIGATION,
  activeSkill,
  isNavigationItemActive,
  type NavigationItem,
} from "@/lib/navigation";

export type HeaderAccount = { primary: string; secondary: string };

function isLocked(item: NavigationItem, access: Access) {
  return item.feature ? canUse(access, item.feature) !== true : false;
}

function meItems(access: Access) {
  return [...ME_NAVIGATION, ...(access === "admin" ? ADMIN_NAVIGATION : [])];
}

const anyActive = (items: NavigationItem[], pathname: string) =>
  items.some((item) => isNavigationItemActive(item, pathname));

/** Today + the four skill tabs: one row beside the logo on desktop, a full-width second row on mobile. */
export function SkillTabs({ access, variant, className }: { access: Access; variant: "desktop" | "mobile"; className?: string }) {
  const pathname = usePathname();
  const current = activeSkill(pathname, useSearchParams().get("skill"));
  const todayActive = current === null && isNavigationItemActive(TODAY_NAVIGATION, pathname);
  // On mobile the badge stacks under the label; unlocked tabs keep an invisible slot so labels line up.
  const anyLocked = variant === "mobile" && SKILL_NAVIGATION.some((item) => isLocked(item, access));

  const tabClass = (active: boolean) =>
    cn(
      "relative flex items-center font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40",
      "after:absolute after:bottom-0 after:h-0.5 after:rounded-full",
      variant === "mobile"
        ? "flex-1 flex-col justify-center gap-0.5 px-1 text-xs sm:text-[13px] after:inset-x-2.5"
        : "gap-2 px-3 text-[15px] after:inset-x-3",
      active ? "text-accent after:bg-accent" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <nav aria-label="Primary" className={cn(variant === "mobile" ? "flex items-stretch justify-between px-1 sm:grid sm:grid-cols-5 sm:px-0" : "flex self-stretch", className)}>
      <Link
        href={TODAY_NAVIGATION.href}
        aria-current={todayActive ? "page" : undefined}
        className={tabClass(todayActive)}
      >
        <span>{TODAY_NAVIGATION.label}</span>
        {anyLocked && <PreviewBadge className="invisible" />}
      </Link>
      {SKILL_NAVIGATION.map((item) => {
        const active = item.skill === current;
        const locked = isLocked(item, access);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={tabClass(active)}
          >
            <span>{item.label}</span>
            {(locked || anyLocked) && <PreviewBadge className={locked ? undefined : "invisible"} />}
          </Link>
        );
      })}
    </nav>
  );
}

type CloseComponent = typeof DropdownClose | typeof DialogClose;

function MenuLinks({ items, pathname, access, Close }: { items: NavigationItem[]; pathname: string; access: Access; Close: CloseComponent }) {
  return items.map((item) => {
    const Icon = item.icon;
    const active = isNavigationItemActive(item, pathname);
    return (
      <Close key={item.href} asChild>
        <Link href={item.href} aria-current={active ? "page" : undefined} className={dropdownItemVariants({ active })}>
          <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>{item.label}</span>
          {isLocked(item, access) && <PreviewBadge className="ml-auto" />}
        </Link>
      </Close>
    );
  });
}

function AccountSummary({ account }: { account: HeaderAccount }) {
  return (
    <div className="px-3 pb-2 pt-2">
      <p className="truncate text-sm font-medium text-foreground" title={account.primary}>{account.primary}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{account.secondary}</p>
    </div>
  );
}

function SignOutItem({ access }: { access: Access }) {
  // A guest can't sign back in to an anonymous account, so the Account page calls it "End demo".
  return (
    <SignOutButton
      variant="ghost"
      className={cn(dropdownItemVariants(), "h-auto justify-start")}
      label={
        <>
          <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          {access === "guest" ? "End demo" : "Sign out"}
        </>
      }
    />
  );
}

function MenuTrigger({ label, active }: { label: string; active: boolean }) {
  return (
    <DropdownTrigger asChild>
      <Button variant={active ? "soft" : "ghost"} className={cn("gap-1 px-3 text-sm font-medium", !active && "text-muted-foreground hover:text-foreground")}>
        {label}
        <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      </Button>
    </DropdownTrigger>
  );
}

export function ToolsMenu({ access }: { access: Access }) {
  const pathname = usePathname();
  return (
    <Dropdown>
      <MenuTrigger label="Tools" active={anyActive(TOOLS_NAVIGATION, pathname)} />
      <DropdownContent aria-label="Tools">
        <MenuLinks items={TOOLS_NAVIGATION} pathname={pathname} access={access} Close={DropdownClose} />
      </DropdownContent>
    </Dropdown>
  );
}

export function MeMenu({ account, access }: { account: HeaderAccount; access: Access }) {
  const pathname = usePathname();
  const items = meItems(access);
  return (
    <Dropdown>
      <MenuTrigger label="Me" active={anyActive(items, pathname)} />
      <DropdownContent aria-label="Me">
        <AccountSummary account={account} />
        <DropdownSeparator />
        <MenuLinks items={items} pathname={pathname} access={access} Close={DropdownClose} />
        <DropdownSeparator />
        <SignOutItem access={access} />
      </DropdownContent>
    </Dropdown>
  );
}

/** Mobile ☰: the Tools and Me groups in one sheet below the header. */
export function MobileMenu({ account, access, className }: { account: HeaderAccount; access: Access; className?: string }) {
  const pathname = usePathname();
  const items = meItems(access);
  const active = anyActive(TOOLS_NAVIGATION, pathname) || anyActive(items, pathname);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant={active ? "soft" : "ghost"} size="icon" aria-label="Open menu" className={className}>
          <Menu className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="left-3 right-3 top-[calc(var(--site-header-height)_+_0.5rem)] max-h-[calc(100dvh_-_var(--site-header-height)_-_1rem)] w-auto max-w-none translate-x-0 translate-y-0 overflow-y-auto p-3 sm:max-w-none">
        <DialogHeader className="mb-1 px-3 pt-1">
          <DialogTitle>Menu</DialogTitle>
        </DialogHeader>
        <DropdownLabel>Tools</DropdownLabel>
        <MenuLinks items={TOOLS_NAVIGATION} pathname={pathname} access={access} Close={DialogClose} />
        <DropdownSeparator className="-mx-3" />
        <DropdownLabel>Me</DropdownLabel>
        <AccountSummary account={account} />
        <MenuLinks items={items} pathname={pathname} access={access} Close={DialogClose} />
        <SignOutItem access={access} />
      </DialogContent>
    </Dialog>
  );
}
