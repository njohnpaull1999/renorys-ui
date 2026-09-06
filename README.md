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
