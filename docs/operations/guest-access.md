# Guest access and invites

Status: shipped with `feat/guest-access`. Updated 2026-10-08.

Three access levels: **guest** (one-click anonymous account, limited features, deleted after 7 days), **full** (invite code, Google or email code), **admin** (the owner). Code map is in `CLAUDE.md` under "Access levels".

## Before the first deploy

- Vercel Production has `CRON_SECRET` set (the cleanup route returns 401 without it).
- `AUTH_SIGNUP_ENABLED` is unset or `true`. Its default changed, so a leftover `false` makes every invite sign-up fail with `SIGNUP_CLOSED`.
- `AUTH_RATE_LIMIT_ENABLED` is not set.

## Sign-up behavior

- A new account needs an invite code. Google sign-up carries the code through Better Auth's signed OAuth state; email-code sign-up reads the `sundew_invite` cookie (10 minutes).
- Sign-in codes by email go only to existing accounts, or to new addresses that hold a valid invite cookie.
- A guest who signs up with a code gets a new full account; the guest account and its demo data are deleted.

## Create an invite

Open `/admin/invites`. Codes are plaintext and revocable; revoking stops new sign-ups with that code, not existing accounts.

A user who created invite codes cannot be deleted (admin removal or script) until those codes are reassigned or deleted; the delete is refused before any data is removed.

## Turn guests off

Set `GUEST_ACCESS_ENABLED=false` in Vercel (Production) and redeploy. The button disappears and guest creation is rejected. Existing guests keep working until the cleanup deletes them.

## Stop all sign-ups

Set `AUTH_SIGNUP_ENABLED=false` in Vercel and redeploy. No new full accounts, with or without a code. Guests are still created unless you also set `GUEST_ACCESS_ENABLED=false`. Unset means `true`.

## Cleanup job

- Route: `/api/cron/cleanup-guests`, Vercel Cron, daily at 09:00 UTC (`vercel.json`). It needs `CRON_SECRET`; without it the route returns 401.
- Each run deletes at most 250 guests older than 7 days (more than the daily cap of 200), oldest first, and stops after 240 s to stay inside Vercel's 300 s limit. Each guest is re-checked right before deletion (still anonymous, still past the cutoff).
- It logs `guest cleanup {…}` in Vercel logs and returns `{ deleted, failed, skipped, stoppedEarly, totals }`. `failed` rows and anything left after `stoppedEarly: true` are picked up by the next run.
- Run it by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://sundew.jingxuanxu.com/api/cron/cleanup-guests
```

## After a migration

Run `npm run sample:check` (seeds and deletes the sample workspace in a rolled-back transaction). Also run it before deploys.

If it fails, the fixtures no longer match the schema:

1. Sign in locally as `sample-author@example.com` (the email code prints in the dev console).
2. Re-run `npm run sample:export -- --email sample-author@example.com`. This rewrites `src/lib/sample-workspace/fixtures/workspace.json`.
3. Run `npm run sample:lookups -- --yes` only if the sample texts changed. It calls OpenAI and costs tokens.

Drafts live in `src/lib/sample-workspace/source/`; `data/` is gitignored.

## Sample notebook cards

Guests cannot create notebook cards (that needs the paid-AI tutor), so each new guest gets copies of the sample author's active free-set (G-1, G-2) grammar, hearing and comprehension cards (vocabulary cards are skipped: they need a vocabulary gap row to show up). The copy runs from the database at guest creation; card text quotes exam sentences, so nothing is exported into the repository.

To author them: sign in locally as `sample-author@example.com`, open G-1 or G-2 questions and add cards through the tutor. Aim for about 3 per skill, with more than one kind. Re-author them when G-1 or G-2 is replaced (cards whose question no longer exists are skipped). `npm run sample:check` prints the `tcf_notes` count; it is 0 until the author has cards.

## What guests can use

- **All features are open to guests** (`FEATURES` in `src/lib/access/features.ts`), including AI writing feedback, speaking scoring, Task 2 simulation, TCF tutor, writing coach, quiz/cloze import, micro-drills, dictionary AI, document uploads, and notebook cards.
- **Shared & per-guest AI budgets:** all guest accounts combined share a single **$2/day** AI & speech spend pool (`app:ai:guest:budget:YYYY-MM-DD`, `GUEST_AI_DAILY_BUDGET_USD`, default `2`), and each individual guest account has a **$0.50/day** sub-cap (`app:ai:guest:user:<userId>:YYYY-MM-DD`, `GUEST_AI_PER_USER_DAILY_BUDGET_USD`, default `0.5`) so one guest cannot exhaust the shared pool. Both reset at 00:00 UTC.
- **TCF question bank scope:** guests can open only the free sets (G-1, G-2). Locked questions, writing tasks, and their audio/tutor/coach endpoints are refused server-side (`tcf-scope.ts` / `tcf-guard.ts`).

## Sample speaking scripts

Each new guest gets copies of the sample author's speaking scripts (newest per prompt), copied from the database at guest creation like the sample notebook cards. To author them: sign in locally as `sample-author@example.com`, open a few prompts and generate scripts. `npm run sample:check` prints the `speaking_scripts` count. `sample:export` skips the author's `tcf_notes` and `speaking_scripts` (`DB_COPIED_TABLES`) instead of aborting.

## Limits

- 3 guest sign-ins per IP per hour; 200 guests per UTC day.
- Guests are deleted 7 days after creation.
- Invite-code checks are rate limited (10 per 10 minutes).
