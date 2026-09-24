# Polaris development log

A running record of **why** the code changed and **what was done** to the
tenant, the repository and the deployments, kept so anyone picking the project
up can see the reasoning, not just the diff.

- **Decisions** — one entry per meaningful change: what, why, alternatives
  rejected, and follow-ups. Newest first.
- **Audit log** — every working session, newest first: each action taken,
  including changes to Azure / Microsoft 365 resources, permissions granted,
  deployments and commits, and anything tried that failed.

Architectural decisions with lasting consequences also get a record in
[`docs/decisions/`](decisions/); this log links to them rather than repeating
them.

Conventions: dates are UTC (`YYYY-MM-DD`). Secrets are never written here —
name the setting or file that holds one, never its value. Resource names and
IDs that are not secrets are recorded so they can be found again.

---

## Decisions

### 2026-09-24 · Access review and site settings in Recertify & Renew (POC)

**What.** The review for a selected site now has three steps: **1 · Review
access**, 2 · Recertify, 3 · Renew (`components/governance/site-access.tsx`).
- Access dashboard: people with access, owners against the required minimum,
  guests, and the groups granting access; each group with its source
  (Microsoft 365 group or Polaris `sg-` access group) and what it grants; each
  person with their role and every group they get access through.
- **Remove** stages a removal (from every group listed for that person), shown
  struck through with Undo, summarised in a "changes staged" panel, and
  reflected in the "Members and guests reviewed" attestation. Staged changes
  would be applied on submit; Submit stays disabled, so nothing reaches
  Microsoft 365.
- Removing an owner is refused when it would leave fewer than the required
  owners — 2 for Confidential and above (POL-003), otherwise 1 — with the reason
  shown, as the real service would enforce.
- **Site settings** (button in the site header, opens a side sheet): general,
  sharing and access, ownership and lifecycle settings, read-only; "Edit
  settings" disabled. Named "Site settings" (rather than "Edit site
  policies") because it is where owners expect site configuration, and the
  governing *policies* are already a separate admin page.

**Data.** Access is **real**: for the six queued sites, Microsoft 365 group
owners and members and (for Polaris sites) `sg-<site>-Owners/Members`
membership, read from the tenant. Sharing links and direct SharePoint
permissions are not shown (they need SharePoint permissions the preview does
not use) and the page says so. Sharing and lifecycle values in Site settings
are illustrative.

**Why staged, not immediate.** Access changes belong to the review: the owner
removes people, then attests that everyone left needs access, and both are
recorded together. Staging also keeps the POC honest: removal is explorable
but changes nothing.

### 2026-09-24 · Certification and recertify/renew pages (POC, no functionality)

**What.** Two preview pages under Governance:
- **Certifications** (`components/governance/certifications-page.tsx`): KPIs
  (certified / due in 30 days / overdue / never certified / not enrolled), the
  certification policy (POL-005 cadence by sensitivity, reviewers, reminders,
  escalation), review campaigns with progress, and a table of every site with
  last certified, certified-until, a time-remaining bar and status. Filter tabs
  and search work client-side; every action button is disabled.
- **Recertify & Renew** (`components/governance/recertify-renew-page.tsx`,
  new nav item): the owner's queue of sites needing attention (most urgent
  first) and, for the selected site, the recertification attestations and the
  renewal decision (renew 6 / 12 months, archive, delete). Checkboxes and the
  decision can be clicked to explore the form; Submit and Delegate are disabled.

**Data.** `lib/mock/site-lifecycle.ts`. Sites are **real**: 16 Microsoft 365
group sites read from the tenant (names, URLs, owners, creation dates); system
groups (All Company, Viva Engage, Deprecated) excluded. For Polaris-provisioned
sites, sensitivity and division come from the governed name. Everything else is
**illustrative**, because the tenant holds no certification records and no group
expiration policy: certification, activity and lease dates are invented, and the
pre-Polaris sites are shown as onboarded with an assumed sensitivity so that the
due / overdue / expired states have real sites to attach to. The two migration
POC sites are left not enrolled. States are computed against a fixed
"as of" date (24 Sep 2026) so the preview renders the same every day.

**Why this shape.** Requested as a POC with real sites and no functionality.
It follows the existing Templates / Policies preview pattern (static data, a
visible notice of what is and isn't real, disabled actions) so it is not
mistaken for a working feature. The cadence reuses POL-005 from the Policies
page rather than inventing a second rule.

**Rejected.** Fetching sites live from Graph: the browser has no Graph token
for this, and a POC with live reads but no writes would be half-functional.
Inventing certification dates for Polaris sites *before* they were created
(the first draft did this for one site; caught and corrected).

### 2026-09-24 · Browser tab icon

**What.** `app/icon.svg` (Polaris mark: the header's Sparkles star, filled
white, on the brand blue `#2b6ab1` = `--brand`), plus `app/favicon.ico`
(16/32/48 px, PNG-encoded) and `app/apple-icon.png` (180 px, full bleed — iOS
rounds it). Next.js's `app/` icon file conventions add the `<link>` tags; no
layout change.

**Why these choices.** The Sparkles star is already the product's mark in the
header, so the tab matches the app. At 16 px its small accents blur, so only the
main star is kept. The SVG serves current browsers; the `.ico` covers older
ones and Safari's tab strip; the apple icon covers home-screen bookmarks.
Rendered from the SVG with the e2e project's Playwright Chromium, so every size
comes from one source.

**Not changed.** `public/icon.svg`, `public/icon-*-32x32.png`,
`public/apple-icon.png` and the `placeholder*` files are leftovers from the v0
scaffold, and nothing references them. They were left in place; they can be deleted.

### 2026-09-24 · Sensitivity labels via Exchange Online app-only (in progress)

**Problem.** Provisioning cannot apply Purview container labels. Graph's
`PATCH /groups/{id}` with `assignedLabels` returns
`401 App-only token is not supported` for client-credentials tokens; no Graph
application permission changes that. Every workspace is created unlabelled and
recorded with a control gap.

**Decision.** Apply the label with Exchange Online PowerShell,
`Set-UnifiedGroup -Identity <groupId> -SensitivityLabelId <labelGuid>`, signed
in app-only with a certificate. The group's label then flows to its SharePoint
site and Team.

**Requires.**
1. Sensitivity labels enabled for Microsoft 365 groups in Entra ID
   (`Group.Unified` directory setting `EnableMIPLabels = True`) and the labels
   synced from Purview (`Execute-AzureAdLabelSync`). *Found on 2026-09-24: the
   tenant has no `Group.Unified` setting at all, so this was off — a
   prerequisite for any labelling route, including the Graph one.*
2. `Exchange.ManageAsApp` (Office 365 Exchange Online, application permission)
   on the Polaris Workspace API app, with admin consent.
3. The **Exchange Administrator** directory role on the app's service
   principal — `Exchange.ManageAsApp` lets an app sign in to Exchange; the role
   is what lets it run `Set-UnifiedGroup`. Can be narrowed to a custom Exchange
   RBAC role later.
4. A certificate credential on the app: Exchange app-only sign-in accepts
   certificates, not client secrets.

**Alternatives considered.**
- *On-behalf-of the requester* (delegated `assignedLabels`): Purview's intended
  model, but labelling only works while the requester's token is valid, which
  breaks for requests that wait on approval.
- *Dedicated service user account* (what AvePoint appears to do, inferred from
  its public docs — not confirmed): works unattended, but needs a password-based
  account excluded from MFA / Conditional Access. Rejected as the weaker
  security posture.
- *Labelling the SharePoint site directly*: group-connected sites take their
  label from the group, so this does not apply to what Polaris provisions.

**Open questions, to settle after the tenant test.**
- Runtime: PowerShell 7 + `ExchangeOnlineManagement` inside the API container
  (simplest; larger image, ~10–20 s sign-in per call) versus a small separate
  PowerShell Function App fed by a queue (keeps the Python image lean).
- Where the certificate's private key lives for the deployed API: an app
  setting for the POC, Key Vault as the target.

### 2026-09-24 · Searchable dropdown replaces choice pills in the create flow

**Why.** Pills do not scale — a list of people or divisions outgrows the
composer — and cannot be filtered. Requested for UX.

**What.** `components/workspace/choice-picker.tsx`: a hand-built ARIA 1.2
combobox (no new dependency). Opens upwards from the composer and on focus, so
options are visible without a click as the pills were; searches the label and
the hint (a person's UPN, a type's description); full keyboard support. Option
accessible names are the label only, so "Confidential" and "Strictly
Confidential" stay distinguishable. `ChoiceChips` removed (no other users).
E2E spec updated to drive the dropdown, including search-by-email + Enter.

### 2026-09-24 · Explicit development acting user (`NEXT_PUBLIC_POLARIS_DEV_USER`)

**Why.** Commit `1c7382f` rightly stopped defaulting the acting user to a demo
person, but builds without MSAL (local mock development, E2E) then had no user,
so the create flow's primary owner never resolved; E2E had failed since.

**What.** `ACTING_USER` takes `NEXT_PUBLIC_POLARIS_DEV_USER` **only when sign-in
is not configured**, so it can never stand in for a real session. The E2E build
sets it to the seed user.

### 2026-09-24 · Migration 0004 creates the `default` tenant if missing

**Why.** 0004 seeds sensitivity labels for tenant `default`, a row only the
app's startup bootstrap created — after migrations. Fresh databases (CI) failed
the foreign key. Inserting with `on conflict do nothing` leaves existing
databases untouched; bootstrap corrects the host on first start.

### 2026-09-24 · GitHub Actions deploy both Function Apps via OIDC

**Why.** Requested: deploy from GitHub rather than by hand.

**What.** `build-deploy-migration-manager.yaml` (test → Flex deploy with remote
build → assert functions indexed) and `deploy-service-container-api.yaml` (test
→ `az acr build` → `alembic upgrade head` → switch image → wait for health).
Sign-in is OIDC to managed identity `id-polaris-github` (Contributor on the two
resource groups only; no secret in GitHub).

**Notable details.**
- Only the image / code changes on deploy; app settings stay owned by the
  infra scripts, so a push cannot wipe a setting that lives only in Azure.
- `az functionapp config set --linux-fx-version` is rejected for Functions on
  Container Apps; `config container set` is used and keeps the managed-identity
  registry pull.
- Client ID variable is `AZURE_DEPLOY_CLIENT_ID`, because `AZURE_CLIENT_ID`
  already held the Graph app used by `graph-check.yml`.
- The repo sends GitHub's ID-based OIDC subject
  (`repo:owner@id/name@id:…`); both subject formats are registered.

### 2026-09-24 · CORS allows `polaris*.renit.co.uk`

One anchored regex covers `polaris*.vercel.app` and `polaris*.renit.co.uk`
(Starlette accepts a single regex). Tests cover look-alike and suffix attacks.

### 2026-09-23 · OneNote notebooks copied whole, server-side

**Why.** Notebooks are *package* items; uploading their `.one` parts produces a
plain folder, so the engine skipped them — silently, reporting Succeeded.

**What.** Notebooks are enumerated as one item and copied with Graph
`driveItem/copy`, polling the (pre-authenticated) monitor URL. Conflicts are
resolved before the copy (skip / overwrite → recycle bin / rename). Verified the
destination has the `oneNote` package facet. Dry runs count notebooks
separately.

### 2026-09-22 · Native migration engine replaces SPMT on VMs

See the migration-manager `README.md`. Durable Functions orchestrator on Flex
Consumption, triggered by Event Grid; the API publishes requests and applies
status events from a queue, guarded by per-event sequence numbers (Event Grid
does not guarantee order). Schema migration `0007`.

---

## Audit log

### 2026-09-24 — Access review and site settings

- Read the tenant (read-only): owners and members of the six queued sites'
  Microsoft 365 groups, the list of `sg-*` access groups, and the members of
  the `sg-` groups for WM-test13-INT and GA-gadddealsitetest01-CONF.
- Added `components/governance/site-access.tsx`; extended
  `lib/mock/site-lifecycle.ts` with people, access grants and `minimumOwners`;
  updated `recertify-renew-page.tsx` (three steps, Site settings button,
  staged-changes panel, updated notice).
- `tsc --noEmit` passes. Screenshots reviewed: staging two removals on ren-it,
  the Site settings sheet, and POL-003 blocking both owners on the Confidential
  deal site. Added a disabled "Add people" button after the review. The :3000
  dev server was stopped for the screenshots (temporary :3001 server) and
  restarted. Not committed.

### 2026-09-24 — Certification and recertify/renew POC pages

- Read the tenant (read-only): listing SharePoint sites via
  `/sites?search=*` was **403** for the CLI token; used Microsoft 365 groups
  instead (30 found), then fetched owners and mail nicknames for 16 of them.
- Added `lib/mock/site-lifecycle.ts`,
  `components/governance/{lifecycle-badges,certifications-page,recertify-renew-page}.tsx`;
  wired `certifications` and the new `recertify-renew` item into
  `app-shell.tsx` / `nav-config.ts`.
- Verified the derived states with a Node script, `tsc --noEmit` passes, and
  reviewed full-page screenshots of both pages (fixed a single-owner wording
  bug found in them). Screenshots were taken from a temporary sign-in-free dev
  server on :3001; the agent's :3000 dev server was stopped for that and
  restarted afterwards. Not committed.

### 2026-09-24 — Browser tab icon

- Added `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`; rendering
  script kept in the agent scratchpad (not in the repo). Verified the running
  dev server emits `favicon.ico`, `icon.svg` and `apple-touch-icon` links, and
  checked the 32 px and 180 px renders visually. Not committed.

### 2026-09-24 — Question: what is Exchange and why use it

- Answered only; no changes. Explained that Exchange Online stores Microsoft
  365 group properties, so it is the one service that accepts a group's
  sensitivity label from an app signing in without a user; that the current
  sync step uses Security & Compliance PowerShell, which ships in the same
  `ExchangeOnlineManagement` module but is a different service; and what it
  would cost to avoid Exchange.

### 2026-09-24 — Label sync diagnosis: session opened as a non-admin account

- `Connect-IPPSSession` connected (REST banner shown), but as
  `nithish.rajkrish@CloudAventa.onmicrosoft.com`. Checked (read-only): that
  account has **no directory role assignments**. Security & Compliance loads
  only the cmdlets the signed-in account's roles allow, which explains
  `Get-Label` / `Execute-AzureAdLabelSync` being missing. Asked the user to
  reconnect as the Global Administrator `CloudAventa@CloudAventa.onmicrosoft.com`.
  No changes made.

### 2026-09-24 — Label sync diagnosis: module present

- The user confirmed that `ExchangeOnlineManagement` 3.10.1 is installed and loaded, which
  rules out a missing module. Still waiting on the output of `Connect-IPPSSession`
  itself. No changes made.

### 2026-09-24 — Label sync diagnosis: no Security & Compliance session

- The user's interactive diagnostics: neither `Get-Label` nor
  `Execute-AzureAdLabelSync` exists in the session. `Get-Label` is loaded by
  any Security & Compliance session, so `Connect-IPPSSession` is not
  connecting (not a role or cmdlet problem). Asked for the output of the
  connect command itself and the module version. No changes made.

### 2026-09-24 — Label sync: cmdlet still not recognized

- The user ran the corrected sync in local PowerShell; `Execute-AzureAdLabelSync`
  was still "not recognized".
- Checked (read-only): the signing-in admin `CloudAventa@CloudAventa.onmicrosoft.com`
  holds Global Administrator, Security Administrator and User Administrator, so
  role-based cmdlet filtering is an unlikely cause. Microsoft's current guide
  (learn.microsoft.com/purview/sensitivity-labels-teams-groups-sites, updated
  2026-05) still documents `Connect-IPPSSession` + `Execute-AzureAdLabelSync`,
  so the cmdlet is not retired.
- Most likely cause: `Connect-IPPSSession` did not connect, and in a one-line
  `pwsh -Command` its error scrolls away. Asked the user to rerun interactively
  with diagnostics. No changes made.
- Noted from the same guide: `Set-SPOSite -Identity <url> -SensitivityLabel
  <guid>` is a documented SharePoint route to label a site; worth comparing
  with the Exchange route later.

### 2026-09-24 — Purview label sync did not run

- The user reported that the sync command printed by `setup-exchange-labels.sh`
  failed. `Connect-IPPSSession` has no `-Device` switch (only
  `Connect-ExchangeOnline` does), so no session opened, and
  `Execute-AzureAdLabelSync` (loaded only by a session) was "not recognized".
  **The labels are not yet synced to Entra ID.** The agent's command was wrong.
- Fix: run PowerShell locally (`brew install powershell`), so
  `Connect-IPPSSession` can open a browser sign-in; container PowerShell has no
  browser. The printed command in the setup script needs correcting to match.

### 2026-09-24 — Setup verified; Exchange label test interrupted

- User ran `setup-exchange-labels.sh` and the Purview label sync. Verified
  read-only: `EnableMIPLabels=True`, one certificate on app `5247dfcc-…`,
  `Exchange.ManageAsApp` granted, Exchange Administrator assigned.
- Started `test_exchange_label.sh` on group `polmig-poc-dst`
  (`5a8923b0-…`) with label Internal; the user stopped it because it was slow
  and showed no output. Result unknown: the label may or may not have been
  applied. Cause of the slowness: first-run container image pull and
  module install from PowerShell Gallery, with output buffered by `| tail`.

### 2026-09-24 — Attempted to run `setup-exchange-labels.sh`

- User asked the agent to run the setup and test scripts. The agent's run of
  `setup-exchange-labels.sh` was **blocked by the Claude Code permission
  classifier** ("Permission Grant") before any step executed — nothing was
  changed in the tenant. Not worked around; handed back for the user to run.
- The test script depends on the setup (certificate, grant, role, label sync),
  so it was not run.

### 2026-09-24 — Question: Exchange labels vs Purview sensitivity labels

- Answered only; no code, tenant or deployment changes. Key point for the
  labelling work: `Set-UnifiedGroup -SensitivityLabelId` applies the *same*
  Purview sensitivity label as Graph `assignedLabels` — Exchange is only the
  route in, not a different kind of label. A container label governs the
  group/site/Team's settings (privacy, guest access, external sharing,
  unmanaged-device access); it does not encrypt the files inside.

### 2026-09-24 — Exchange labelling: prerequisites and setup

- Verified in the tenant (read-only):
  - `Exchange.ManageAsApp` app role id `dc50a0fb-09a3-484d-be87-e023b12c6440`
    on Office 365 Exchange Online (`00000002-0000-0ff1-ce00-000000000000`).
  - Exchange Administrator role template `29232cdf-9323-42fd-ade2-1d097af3e4de`.
  - Polaris Workspace API (`5247dfcc-…`) holds Graph `Group.ReadWrite.All`,
    `User.Read.All`, `Sites.FullControl.All`; no certificate; no directory roles.
  - **No `Group.Unified` group setting exists → `EnableMIPLabels` is off.**
  - Tenant initial domain `CloudAventa.onmicrosoft.com`.
- Added `services/api/infra/setup-exchange-labels.sh` (for the user to run:
  creating credentials and granting roles is blocked for the agent) and
  `services/api/scripts/test_exchange_label.sh`.
- Created this log; added a `CLAUDE.md` rule and a `UserPromptSubmit` hook so
  every future prompt is logged here.

### 2026-09-24 — Searchable dropdown

- Added `choice-picker.tsx`, wired it into `live-create-flow.tsx`, removed
  `ChoiceChips`, updated `e2e/tests/create-workspace.spec.ts`.
- `tsc --noEmit` passes; the 3 create-flow E2E tests pass locally against an
  in-memory API (:8010) and a dev UI (:3001). Screenshot reviewed.
- Stopped and restarted the agent's own dev server on :3000 (Next.js allows
  one dev server per project). Not committed.

### 2026-09-24 — Redirect URI

- Added SPA redirect URI `https://polaris.renit.co.uk` to app `5247dfcc-…`
  (kept the Vercel URL and `http://localhost:3000`).

### 2026-09-24 — E2E repaired

- Fixed migration 0004 (fresh-DB foreign key); tested every migration from
  empty, down to base and up again, on a throwaway Postgres; 178 API tests pass
  with a database. Shipped in the user's commit `1049a7c`.
- Found the second failure (no acting user since `1c7382f`); fixed with
  `NEXT_PUBLIC_POLARIS_DEV_USER`; committed and pushed `29eb4df`. E2E green:
  6 passed, 1 skipped (migration spec needs a source site).

### 2026-09-24 — GitHub deployments

- Created `id-polaris-github` (user ran `setup-oidc.sh`); agent added the
  ID-based federated credential `github-production-ids` after the first run
  failed with `AADSTS700213`.
- Re-ran both deploy workflows: API image `polaris-api-func:a239bbd…` live and
  healthy, migrations applied; migration manager deployed, functions indexed.
- Repo variables set: `AZURE_DEPLOY_CLIENT_ID`, `AZURE_SUBSCRIPTION_ID`,
  `AZURE_TENANT_ID` (value unchanged).

### 2026-09-24 — CORS and API redeploy

- Changed `app/cors.py`; redeployed the API with `infra/deploy.sh`; preflight
  verified for both origins, look-alike rejected.

### 2026-09-23 — OneNote support

- Implemented package copy; published migration-manager; migrated
  `itpoloint` (256 files + notebook `Testing`) to workspace `ws-3f8d7abeb8b3`
  (`mig-d588d89f4425`, 257/257). Destination notebook has the `oneNote` facet.

### 2026-09-22 — Migration engine, API and UI rework, Azure deployment

- Built `migration-manager/`, reworked the API and UI for it, deployed the API
  as a containerized Function App (`func-polapi-perrm346wmhua`), end-to-end
  tests locally and in Azure. Details in `migration-manager/README.md` and
  `services/api/README.md`.
