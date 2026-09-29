# PolarisX UI redesign plan

**Status:** Milestone 1 (design foundation + Home), revision 2 on 2026-09-29, after the owner judged revision 1 too loosely based on the mock-up. The mock-up is now the visual authority for Home.
Every other page waits until Home is approved.
**Visual reference:** the PolarisX target mock-up supplied by the product
owner. Competitor screenshots are references only and are not copied.

---

## 1. Current architecture (inspected)

| Area | What exists |
|---|---|
| Framework | Next.js 16.3 (App Router, Turbopack), React 19, TypeScript 5.7. See `AGENTS.md`: this Next.js has breaking changes, so `node_modules/next/dist/docs/` is authoritative. |
| Routing | Two routes: `/` (`app/page.tsx`) and `/diagnostics`. Every product page is a client-side view inside `AppShell` (`components/app-shell/app-shell.tsx`), switched by `activeItem`. There is no URL per page. |
| Styling | Tailwind CSS v4 with CSS-variable tokens in `app/globals.css` (`@theme inline`), `tw-animate-css`, and `shadcn/tailwind.css`. |
| Components | shadcn/ui (style `base-nova`) on Base UI, in `components/ui/`: sidebar, table, tabs, dropdown, dialog, sheet, tooltip, skeleton, badge, button, input-group, empty and more. |
| Icons | lucide-react, one family, with a global stroke of 1.75. Product concepts map to icons in `lib/icons.ts` (`ConceptIcon`, `StatusIcon`). |
| Fonts | Geist through `next/font/google` (`app/layout.tsx`). |
| Design rules | `docs/design-system.md`, enforced by `scripts/check-design.mjs` (`pnpm check:design`): no icon tiles, fixed icon sizes, no micro-labels, no raw colours, no sparkle. |
| Shell | `AppSidebar` (shadcn `Sidebar`, `collapsible="icon"`, navy tokens), `TopBar` (title, a static search box, `ConnectionIndicator`, notifications, help, avatar, sign out), and `nav-config.ts`. |
| Home | `HomeDashboard`, made of `AICommandPanel` (greeting, free-text task box, 6 task buttons), `GovernanceOverview` (4 `Stat` cards), `MyWorkspacesTable`, `PendingActions`, `RecentActivity`, `DataSourceBanner` and `VersionFooter`. |
| API client | `lib/api/client.ts` (fetch, `NEXT_PUBLIC_POLARIS_API_URL`, `X-Polaris-User`), `lib/api/adapters.ts` and `types.ts`; hooks `useApi`, `useSectionData`, `usePolling` and `useCurrentUser`. |
| Auth | MSAL (`components/auth/*`, `lib/auth/msal-config.ts`), gated by `SignInGate`. With no MSAL configuration it falls back to dev-user mode. |
| Tests | Playwright E2E (`e2e/`) against a real local API; there are no frontend unit tests. The API has pytest. |
| Commands | Dev: `pnpm dev` (`next dev`). Build: `pnpm build`. Design check: `pnpm check:design`. Type-check: `tsc --noEmit` (the build skips type errors via `ignoreBuildErrors`, so this matters). **There is no lint script and no ESLint config.** |

## 2. Data Home can truthfully show

| Home element | Source | Real? |
|---|---|---|
| Greeting name | `GET /me` → `displayName` | Yes |
| Active workspaces, Open violations, Pending approvals, Certifications due | `GET /dashboard/metrics` (`m-active`, `m-violations`, `m-approvals`, `m-cert`), computed from stored workspaces and requests | Yes |
| Needs your attention | `GET /workspaces?mine=true`: status `Policy Violation`, `Certification Due` or `Awaiting Approval`, control gaps, certification date | Yes |
| `GET /dashboard/pending-actions` | Its "Access reviews" count is **hard-coded to 5** in `services/api/app/api/routes/dashboard.py` | **Not used by the new Home.** The backend is left unchanged and the issue is reported. |
| Recent activity | `GET /audit?limit=8` | Yes |
| Storage overview (total, active, archived) | **No API exists** | **Omitted.** It is added when a storage endpoint exists. |
| Last activity per workspace | Not in the workspace API | Omitted |
| Navigation counters | Were **hard-coded** (5, 2, 1, 3) in `nav-config.ts` | Replaced with `/dashboard/metrics` counts where one exists (violations, approvals, certifications). Access Reviews gets none. |
| Notifications "4 new" and red dot | Hard-coded | Removed. There is no notifications API. |

## 3. Design direction

The target is Microsoft Entra, Azure and Fabric-style administration:
- a deep navy navigation rail on a very light neutral canvas;
- one accent blue;
- colour only for meaning;
- dense tables, few cards, no gradients except the header artwork.

### Tokens (`app/globals.css`)

| Token group | Values |
|---|---|
| Font | `Segoe UI Variable Text`, `Segoe UI`, Geist (already bundled), `system-ui` |
| Type scale | Page title 26px semibold; section 16px semibold; body 14px; table 13px; metadata 12px; navigation 13.5px |
| Spacing | Tailwind's 4px scale, in steps of 4, 8, 12, 16, 20, 24, 32 and 40 |
| Radius | `--radius` 0.5rem; panels 8–10px; controls 6px |
| Colour (semantic) | `primary` (Azure blue), `success` (green), `warning` (amber), `destructive` (red), **new `governance` (purple)** for certification |
| Navigation | `--sidebar` deep navy; expanded width **14rem (224px)**; icon rail 3.25rem; 32px items; 16px icons |
| Top bar | 3rem (48px) |
| Tables | Row 44px, header 40px, 13px text, horizontal separators only |

### Icon system

**Keep lucide**, rather than switching to Fluent UI icons:
- it is already the single icon family across roughly 60 files, at one
  stroke weight;
- it has an outline style close to Fluent 2's;
- switching would add a dependency and restyle every page before Home is
  approved.

Rules:
- every concept goes through `lib/icons.ts`;
- navigation 18px, inline and actions 16px, feature 20px.

### Brand assets (`public/brand/`)

- `polarisx-mark.svg`: a thin eight-point compass star, with four long
  points and four short diagonals. It is used by `PolarisXMark` in the
  navigation, expanded and collapsed, and by the favicon.
- `polarisx-mountain.svg`: a layered polar range in cool blue at low
  intensity, fading to transparent on the left so the heading stays
  readable. It is used only in the Home header.

Both are hand-authored vectors, shipped with the app, with no remote URLs.

## 4. Components

**New shared** (`components/shared/`):

| Component | Purpose |
|---|---|
| `PolarisXMark` | Bare mark, no tile, in `polaris-mark.tsx` next to the existing tiled `PolarisMark` (used by the chat) |
| `MetricTile` | Compact KPI: small semantic icon, value, label and hint; loading and unavailable states |
| `StatusIndicator` | Dot plus word, for tables; tones success, warning, danger, info, governance, neutral |
| `DataTable` | Typed columns, sorting, text filter hook-up, pagination, loading skeleton rows, empty state, sticky header, 44px rows |
| `ProgressBar` | Thin, accessible, toned; optional percentage |
| `CommandBar` | Primary action, secondary actions, overflow menu |

**Home-only** (`components/dashboard/`): `HomeHeader`,
`NeedsAttention`, `HomeWorkspacesTable`.

**Modified:**
- `AppSidebar` and `nav-config.ts` (layout, counters, account moved to
  the top bar);
- `TopBar` (breadcrumb, search, environment, notifications, help, profile
  menu with sign-out);
- `status.tsx` (governance tone);
- `app-shell.tsx` (a navigation context, so Home can open real pages);
- `globals.css`, `layout.tsx`, `app/icon.svg`;
- `docs/design-system.md` (the updated rules).

**Deliberately unchanged:** `MyWorkspacesTable`, still used by the My
Workspaces page, and every page other than Home, until Home is approved.

## 5. Protected dependencies

- **The create, manage, review and migrate flows** (`CreateFlow`, with
  `intent` and `seedPrompt`) are started from Home exactly as before. The
  free-text task box is kept as a compact "Describe a task" field, and
  `resolveIntent` is unchanged.
- **The GADD and Five Arrows deal-site actions** move to the overflow
  menu, with the same intent.
- **Control-gap confirmation** ("Mark … applied", owners only) stays in the
  workspace row menu.
- **Table refresh after a flow closes** (`refreshKey`) is kept.
- **Auth:** `SignInGate`, MSAL sign-out (now in the profile menu), and
  `X-Polaris-User`.
- **`ConnectionIndicator`**, `data-testid` and `data-tone` for the E2E and
  production checks.
- **API contracts, the backend, the engine and configuration:** not
  touched.
- **E2E selectors on Home:**
  - the h1 greeting pattern;
  - a table row with the workspace name;
  - no "Demo data" text in live mode.
  - `Create a workspace` becomes `Create workspace` (as specified), and
    the spec is updated to match.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Shell changes affect every page | The sidebar and top bar keep the same props and routing; each page's content area is unchanged |
| Hard-coded nav counts removed | Real counts only; no badge when there is no data |
| Segoe isn't on macOS or Linux | The fallback is Geist, then `system-ui` |
| Home loses the "Pending your action" access-review count | It was fabricated (the backend hard-codes 5); reported |
| The design rules said "no icon tiles" | KPI icons use one small, subdued tile in `MetricTile` only, as the target shows; the rule is updated and scoped |

## 7. Sequence

1. Tokens, font and design-system document.
2. Brand mark, mountain artwork and favicon.
3. Shared components: status, metric, table, progress, command bar.
4. Shell: sidebar, top bar and navigation context.
5. The Home command centre.
6. `tsc`, `check:design`, `pnpm build`, and E2E (Home-related specs,
   against the local in-memory API).
7. Run the real app (`pnpm dev`) against the local API, visually QA at
   1920, 1440 and 1366px, and fix issues.
8. Report, and **stop for Home approval**. Later milestones: Workspaces,
   Create Workspace, Governance pages, Migrations, Archive & Restore and
   Administration.
