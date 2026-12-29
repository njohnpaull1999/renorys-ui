# RENORYS web (renorys-ui)

The Next.js web app for RENORYS. Split from the `polaris` repository on
2026-12-29 with its history; `polaris` is kept read-only as the archive.

| Repository | What it holds | How it deploys |
|---|---|---|
| **renorys-ui** (this one) | Next.js app, Playwright tests (`e2e/`), product docs (`docs/`) | Vercel, from Git |
| renorys-api | Python API (`services/api`), migration engine (`migration-manager`) | renorys-infra **Deploy** (UAT), its own workflow (production) |
| renorys-infra | Bicep, environment workflows | GitHub Actions |

## Branches and environments

Environment separation is Vercel's. One Vercel project builds this repository:

| Branch | Vercel environment | Web address | API it calls |
|---|---|---|---|
| `main` | Production | renorys.renit.co.uk, www.renorys.com, ... | production API |
| `staging-release` | Preview, with a branch domain | https://renorys-uat.renit.co.uk | UAT API |
| any other branch | Preview | generated preview URL (Vercel sign-in) | same as Preview default |

The API is chosen at build time by `NEXT_PUBLIC_POLARIS_API_URL`, set in Vercel per
environment; the `staging-release` value is a branch-specific Preview variable. Pointing a
branch at another API is a Vercel variable change and a redeploy, no code change.

Because `staging-release` always serves from the same domain, Microsoft Entra needs one
redirect URI for UAT, not one per preview.

Release flow: work on a `dev/<name>` branch, merge to `staging-release` when it is ready to test
(this deploys UAT), test there, then merge `staging-release` to `main`. The *Branch policy* check
allows only `dev/*` into `staging-release`, and only `staging-release` into `main`.

A push to `main` builds production but does not put it live: automatic assignment of production
domains is off in Vercel. Promote the build in Vercel to release it.

## Local development

```bash
pnpm install
pnpm dev
```

Run the API from a sibling checkout of renorys-api (see its README) and set
`NEXT_PUBLIC_POLARIS_API_URL=http://localhost:8000` in `.env.local`.

---

# Project Polaris

AI-native Microsoft 365 workspace governance platform for large regulated
organisations. This iteration is **UI only** — there is no backend, and all
data is realistic mock data held in `lib/mock-data.ts`.

## What's built

- **Application shell** — collapsible deep-navy left navigation, top bar with
  global search, notifications, help, environment indicator and user profile.
- **Navigation** — Home plus Workspaces, Governance, Operations and
  Administration groups, with user avatar / division / role pinned to the base.
- **Home dashboard** — My Workspaces table, Pending Actions, Governance
  Overview metrics and an audit-style Recent Activity timeline.
- **AI command area** — the primary interaction model. Starting an action
  opens a split screen: conversation on the left, a live governed workspace
  summary on the right that populates progressively as details are gathered.

Other screens (Access Reviews, Migrations, Templates, and so on) are
intentionally not built yet.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · shadcn/ui ·
Lucide icons.

## Local development

```bash
pnpm install
pnpm dev
```

Then open http://localhost:3000.

## Deploying to Vercel

The project is a stock Next.js app and needs **no environment variables** and
no build configuration — Vercel detects the framework and runs
`next build` automatically.

**One-click import** (imports this repository directly):

https://vercel.com/new/import?s=https://github.com/njohnpaull1999/polaris

Pick a project name, leave every build setting at its detected default, and
click Deploy. Vercel returns the live URL when the build finishes.

**Or from the CLI:**

```bash
npm i -g vercel
vercel        # preview deployment
vercel --prod # production deployment
```

## Configuration

Two values connect the frontend and the API. They live in different places
because they are consumed at different times.

| Value | Where it goes | Purpose |
|---|---|---|
| `NEXT_PUBLIC_POLARIS_API_URL` | **Vercel** → Settings → Environment Variables | Where the browser sends API calls. Inlined at build time, so a redeploy is needed after changing it. |
| `CORS_ORIGINS` | **GitHub** → Settings → Secrets and variables → Actions → **Variables** | *Optional.* Extra exact origins, for anything the regex below does not cover. |

Browser origins are matched by **pattern**, not by a hand-maintained list.
Vercel mints a new hostname for every deployment — `polaris-<hash>` for a
one-off, `polaris-git-<branch>` for a branch preview — so an exact allow-list
breaks on every preview. The default pattern
(`services/api/app/cors.py`) admits any `polaris-*.vercel.app` hostname, which
means production, previews and one-off deployments all work with no
configuration at all.

`CORS_ORIGINS` remains for anything the pattern does not cover, such as
`http://localhost:3000` or a custom domain. It is a repository *variable*
rather than a secret on purpose: an allow-list of public origins is not
confidential, and as a variable the value in effect is readable from the deploy
log instead of being masked when you are debugging a CORS failure.

Every deploy preflights a fixed set of origins against the live API — the
shapes Vercel actually mints, plus lookalikes that must be refused — and fails
if any behaves unexpectedly.

**Security note.** The default pattern is deliberately broad and is only
acceptable while the service holds mock data behind no authentication. Vercel
project names are not reserved, so a third party could register
`polaris-anything.vercel.app` and reach this API. Narrow `CORS_ORIGIN_REGEX` to
exact origins — or put real authentication in front — before this service
touches a tenant.

With no `NEXT_PUBLIC_POLARIS_API_URL` set the dashboard runs on the sample data
in `lib/mock-data.ts` and says so in a banner.

## Backend

The governance API lives in [`services/api`](services/api) — a containerised
FastAPI service that provisions the five governed workspace types through a
policy-checked, approved and audited pipeline. It runs against a mock
provisioner with no Microsoft 365 tenant required, and deploys to Fly.io from
its own `fly.toml`. See [`services/api/README.md`](services/api/README.md).

## Project structure

```
app/                    Next.js App Router entry, global styles
services/api/           Python governance API (FastAPI, containerised)
components/app-shell/   Shell, sidebar, top bar, navigation config
components/dashboard/   Home dashboard sections
components/workspace/   Split-screen AI create flow + summary panel
components/shared/      Reusable section headers and status badges
components/ui/          shadcn/ui primitives
lib/                    Mock data, division naming logic, utilities
```
