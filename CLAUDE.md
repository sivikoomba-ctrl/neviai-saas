@AGENTS.md

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

P012 Ai SaaS — multi-tenant SaaS that fuses [P010 Ai CRM](../P010%20Ai%20CRM/CLAUDE.md) and [P011 Ai Email](../P011%20Ai%20Email/CLAUDE.md) into one product, scoped per Organization, with Stripe billing and per-org quotas. Next.js 16 + Prisma 6 + Postgres on Supabase. LCF revenue project.

Status: **PLANNING** — scaffolded. `(auth)/login`, `(auth)/signup`, plus `(app)/contacts|deals|campaigns|compose|analytics` routes exist; not yet deployed.

## Since 2026-12-10: Cloud SQL + own sign-in, not Supabase

The Supabase org was paused for unpaid invoices. The old Supabase project (Nevi Projects) never had the SaaS tables, so no app data moved, only the 2 sign-in accounts (same ids; the email account kept its bcrypt password hash, the Google one its Google id).
- **Data:** Cloud SQL `neviai-apps:asia-south1:neviai-small`, database `saas`, login `saas_app` (URL in secret `saas-database-url`, unix socket, used for both `DATABASE_URL` and `DIRECT_URL`). Tables come from `prisma/migrations/20261210000000_init` (already recorded in `_prisma_migrations`). There is no local route to the DB; apply new SQL with `gcloud sql import sql neviai-small gs://neviai-apps-sqlimport-tmp/<file>.sql --database=saas --user=saas_app`.
- **Sign-in:** new `User` model (`users`: email, bcrypt `password_hash`, `google_sub`). `Membership.userId` = `User.id`. Session = HMAC cookie `saas_session` (`lib/session.ts`, secret `SESSION_SECRET`); `lib/auth.ts` `getCurrentUser()`; `proxy.ts` gates every non-public path. Routes: `/api/auth/login`, `/api/auth/signup` (creates user + org + owner membership), `/api/auth/google` → `/api/auth/callback` (neviai-auth web client, same one SPF uses; redirect URI `https://app.neviai.ai/api/auth/callback` must be in that client), `/api/auth/signout`, `/api/auth/setup` (org for a Google user who has none). No email verification on password sign-up yet.
- **Cloud Run `neviai-saas`:** runtime secrets `DATABASE_URL`, `DIRECT_URL`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (spf-google-client-*), `ANTHROPIC_API_KEY` (saas-anthropic-api-key), `RESEND_API_KEY` (saas-resend-api-key); env `NEXT_PUBLIC_APP_URL=https://app.neviai.ai`, `RESEND_FROM_EMAIL`. Build secret `neviai-saas-env` v2 holds only `NEXT_PUBLIC_APP_URL` (v1 = Supabase, rollback). Sections below that mention Supabase describe the old setup.

## Commands

```bash
npm run dev      # next dev (port 3000 — same as P010, do not run both at once)
npm run build    # next build
npm run start    # next start
npm run lint     # eslint
npx prisma generate
npx prisma migrate dev      # Postgres — uses real migrations (NOT db push, unlike P010/P011)
npx prisma studio
```

## Architecture

- **Next.js 16.2.1** App Router with route groups: `(auth)` for unauth surfaces, `(app)` for the authed product. App Router files live in `app/` (NOT `src/app/`)
- **Prisma 6.19** with the default `prisma-client-js` provider — generates to `node_modules/.prisma/client/`. Note: this is **older than P010/P011 (Prisma 7)** — schema syntax (`@@map`, snake_case columns) reflects Postgres conventions and is incompatible with the libsql adapter used in the companion apps
- **PostgreSQL on Supabase** — `DATABASE_URL` is the pooled connection (PgBouncer port 6543); `DIRECT_URL` is the direct one (port 5432) used only for `prisma migrate`
- **Supabase Auth** — `@supabase/ssr` + `@supabase/supabase-js`. `app/middleware.ts` (or `app/proxy.ts`) gates the `(app)` route group
- **Stripe** for subscription billing — `Organization.stripeCustomerId` and `stripeSubscriptionId` track the customer + sub
- **Resend** for transactional + campaign email
- **Anthropic SDK** for the same AI features as P010/P011, but org-scoped
- **Vercel Analytics + Speed Insights**
- **Tailwind v4**

### Data Model (9 tables, all org-scoped)

Every entity has `org_id` (UUID FK → Organization) and is scoped by it; queries MUST filter by the current user's `org_id` (typically derived from session via Membership lookup).

| Model | Purpose |
|---|---|
| `Organization` | tenant root: name, slug (unique), plan, Stripe IDs, monthly quotas (`emailQuotaMonthly`, `aiQuotaMonthly`, `contactQuota`) |
| `Membership` | (userId, orgId) → role; `userId` is a Supabase Auth user ID, NOT a Prisma User row (no User model — auth is delegated entirely to Supabase) |
| `Contact` | mirrors P010 Contact + `org_id`. `(orgId, email)` is unique (so two orgs can have the same contact email) |
| `Deal` | mirrors P010 Deal + `org_id`. `value` is `Decimal(12, 2)` (NOT Float like P010) |
| `Interaction` | mirrors P010 Interaction + `org_id`. `metadata` is real `Json` (Postgres has it; SQLite does not) |
| `Email` | mirrors P011 Email + `org_id`, plus real FK to `Contact` (not just stored string IDs) and `resendId` for webhook lookups |
| `Campaign` | mirrors P011 Campaign + `org_id` |
| `Template` | mirrors P011 Template + `org_id`. `variables` is real `Json` |
| `Usage` | per-org per-month tally of `emailsSent` + `aiCalls` for quota enforcement; unique `(orgId, month)` |

UUID IDs (`gen_random_uuid()`), snake_case columns via `@map`, table names pluralized via `@@map`.

### Routes

- `(auth)/login`, `(auth)/signup` — Supabase auth
- `(app)/contacts`, `/contacts/new`, `/contacts/[id]` — CRM contacts
- `(app)/deals`, `/deals/new` — pipeline
- `(app)/campaigns`, `/campaigns/new`, `/campaigns/[id]` — email campaigns
- `(app)/compose` — single-email composer
- `(app)/analytics` — usage + quota dashboard
- `(app)/components` — shared route-group UI

## Environment

Required in `.env`:
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase auth + browser client
- `DATABASE_URL` — Supabase pooled Postgres (`?pgbouncer=true`, port 6543)
- `DIRECT_URL` — Supabase direct Postgres (port 5432) — used only for `prisma migrate`
- `ANTHROPIC_API_KEY` — for AI features
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` — transactional mail
- `NEXT_PUBLIC_APP_URL` — own public URL (tracking links, OAuth callbacks)

Stripe keys (when billing goes live): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.

## Multi-tenancy rules

1. **Every query must scope by `orgId`** — there is no global admin surface yet. Forgetting this leaks one org's data to another. Build helpers (`requireOrg`, `getOrgScopedClient`) before adding more routes
2. **Auth → org resolution** — Supabase gives you `userId`. Look up the user's active `Membership` to get `orgId`. If the user has multiple memberships, the active one comes from a session cookie or URL param (TBD — design before adding org-switcher)
3. **Quotas live on Organization, usage lives on Usage** — increment `Usage.emailsSent` / `Usage.aiCalls` and check against `Organization.emailQuotaMonthly` / `aiQuotaMonthly` before each AI call or send
4. **Plan changes flow through Stripe webhooks** — never set `Organization.plan` from the UI; let the webhook be the source of truth

## Cross-app integration

P012 is the SaaS-ified fusion of P010 + P011. Schema-level: P010's `Contact`/`Deal`/`Interaction` and P011's `Email`/`Campaign`/`Template` exist here too, but with `org_id` scoping and real FK relationships. When porting a feature from P010/P011 → P012, copy the logic but: (a) add `orgId` filters everywhere, (b) replace stringly-typed JSON columns with real `Json` (Postgres), (c) replace the SQLite `Float` for money with `Decimal(12, 2)`.

## Conventions

- Money: `Decimal(12, 2)` — not Float (unlike P010 SQLite scaffold)
- IDs: UUID via `gen_random_uuid()` (Postgres-native, not CUID)
- Column naming: snake_case at the DB level via `@map`/`@@map`; keep the Prisma client field names camelCase
- Migration discipline: use `prisma migrate dev` + commit migration files (Postgres needs them; the sister apps using SQLite + `db push` do not)
