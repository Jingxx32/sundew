import { headers } from "next/headers";
import { KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { InviteCodeForm } from "@/components/invite-code-form";
import { SignOutButton } from "@/components/sign-out-button";
import { formatGuestExpiry } from "@/lib/access/limits";
import { auth } from "@/lib/auth/auth";
import { requirePageUser } from "@/lib/auth/session";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Account" };

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requirePageUser();
  if (user.access === "guest") {
    return (
      <div className="mx-auto max-w-3xl px-5 py-8 sm:px-10 sm:py-12">
        <header className="mb-9">
          <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
            Account
          </h1>
          <p className="mt-2.5 text-lg text-muted-foreground">
            You&apos;re exploring Sundew with a demo account
          </p>
        </header>

        <section className="space-y-6 rounded-[24px] border border-border bg-surface p-6 shadow-card sm:p-7">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-lg font-bold tracking-[-0.015em]">Guest</p>
                <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  Demo workspace
                </span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                This demo account and its sample data are deleted on {formatGuestExpiry(user.guestExpiresAt!)}.
              </p>
            </div>
          </div>

          <div className="rounded-[18px] bg-surface-muted p-5">
            <p className="mb-3.5 text-sm leading-relaxed text-muted-foreground">
              Got an invite? Create a full account — it starts fresh; the demo data stays behind.
            </p>
            <InviteCodeForm next="/login?callbackURL=%2Ftoday" />
          </div>

          <div className="pt-1">
            <SignOutButton label="End demo" />
          </div>
        </section>
      </div>
    );
  }
  const linked = await auth.api.listUserAccounts({ headers: await headers() });
  const google = linked.some((account) => account.providerId === "google");

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-10 sm:py-12">
      <header className="mb-9">
        <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
          Account
        </h1>
        <p className="mt-2.5 text-lg text-muted-foreground">
          Your sign-in and the learning history that belongs to it
        </p>
      </header>

      <section className="space-y-6 rounded-[24px] border border-border bg-surface p-6 shadow-card sm:p-7">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <UserRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-all text-lg font-bold tracking-[-0.015em] text-foreground">{user.email}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {user.role === "admin" ? "Administrator" : "Member"}
            </p>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="rounded-[18px] bg-surface-muted px-5 py-4">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Sign-in methods
            </p>
            <p className="mt-2 text-[15px] font-semibold text-foreground">
              Email code{google ? " · Google" : ""}
            </p>
          </div>

          <div className="rounded-[18px] bg-surface-muted px-5 py-4">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Data ownership
            </p>
            <p className="mt-2 text-sm leading-snug text-muted-foreground">
              Documents, answers, vocabulary, feedback and recordings belong to this account. The TCF question bank is shared.
            </p>
          </div>
        </div>

        <div className="pt-1">
          <SignOutButton />
        </div>
      </section>
    </div>
  );
}
