# RenOrisX Platform: assessment and proof of concept

Status: **proof of concept, local only** (2026-10-04). Nothing is committed or
deployed. The existing application is unchanged apart from two additive hooks,
listed under F below.

RenOrisX is presented as a **Microsoft 365 Governance & Data Platform**:

> Govern workspaces, enforce policy, move data and protect Microsoft 365 from
> one place.

The new Platform Home (Level 1) sits above the existing application, which
becomes the Workspace Governance capability (Level 2).

## What exists today (inspected)

- **One Next.js route, `/`.** `app/page.tsx` → `ThemedApp` renders the
  Classic or Modern `AppShell`. That shell switches views internally
  (`activeItem`: `home`, `migrations`, `migration-history`,
  `archive-restore`, `my-workspaces`, `manage-workspace`, `policies`, …).
  There are no per-page URLs.
- **The sidebar** is driven by `nav-config.ts`, one copy per theme.
- **Migration** is the `migrations` and `migration-history` views; **Archive
  & Restore** is the `archive-restore` view.
- **Workspace Governance entry:** `/` (Home).
- **Existing Policies page:** an administrative mock (`policies-page.tsx`).
  It is kept as is.

## A. Route map

| Route | What | Status |
|---|---|---|
| `/platform` | RenOrisX Platform Home (launcher) | **New** |
| `/platform/policies` | Policies & Compliance (POC) | **New** |
| `/` | Existing Workspace Governance app | Unchanged |
| `/?view=<id>` | Opens the existing app on a view (deep link) | **New, optional** |
| `/?view=migrations` | Existing Migration | Via deep link |
| `/?view=archive-restore` | Existing Archive & Restore | Via deep link |

The brief's conceptual routes (`/workspaces`, `/migrations`, `/archive`,
`/insights`, `/ai`) were **not** introduced. They would mean splitting the
single-page shell into real routes, which is a structural change. The `?view=`
deep link gets the same result without regression.

**Conflict reported, not resolved:** `/` is still the Workspace Governance
home. Making `/platform` the landing page (moving the app to `/workspaces`)
is a later, separately approved change.

## B. Component hierarchy

```
app/platform/page.tsx
  PlatformHome                     components/platform/platform-home.tsx
    PlatformChrome                 components/platform/platform-chrome.tsx  (logo, breadcrumb, user)
    hero (product marks)           public/brand/renorisx/{sharepoint,exchange,teams,onedrive}.png
    ServiceCard ×6                 public/brand/renorisx/{workspaces,policies,migration,archive,insights,ai}.png
    Platform overview (Metric ×5)  real data only (see E)

app/platform/policies/page.tsx
  PoliciesModule                   components/platform/policies/policies-module.tsx
    tabs: Policies | Violations | Scope Groups | Activity
    Kpi ×4, policy table
    ViolationsView → ViolationCard (access path), WorkspacePolicyWarning
    PolicyBuilder                  components/platform/policies/policy-builder.tsx
      Details → Scope → Rules → Actions → Notifications → Schedule → Review
  WorkspacePolicyWarning           components/platform/policies/policy-warning.tsx (integration point)
lib/platform/sample-policies.ts    typed model + SAMPLE data
```

## C. Reused

- `PolarisXMark` (star) and `PolarisXWordmark` (RenOrisX).
- `Button`, `Input`, `Switch`, `Checkbox`, `RadioGroup` (`components/ui`).
- `listWorkspaces` and `listMigrations` (API client).
- `useCurrentUser` / `initialsOf`.
- The Modern design tokens (canvas, brand-muted, success/warning/destructive
  tints).
- The existing Workspace Governance, Migration and Archive & Restore views:
  deep-linked, not rebuilt.

## D. New

- **Platform:** `PlatformChrome`, `PlatformHome`.
- **Policies:** `PoliciesModule`, `PolicyBuilder`, `WorkspacePolicyWarning`.
- **Data model:** `sample-policies.ts` (Policy, ScopeGroup with
  `ScopeCriterion` variants, `AccessSource`, Violation, `RemediationMode`).
- **Assets:** 10 icons cut from the supplied high-resolution sheet into
  `public/brand/renorisx/` (256 px, transparent, unstretched).

## E. UI-only or mock at this stage

- **Sample data:** all policies, violations and scope groups, and the policy
  KPIs, are labelled "sample" or "Proof of concept" on screen.
- **Not built:** there is no policy engine, scanner, scope discovery,
  notification or remediation.
- **Disabled:** "Save policy" and the violation actions (Review, Resolve,
  Notify owner, Remove direct membership).
- **Entra group membership:** "Automatically modify Entra group membership"
  is shown off and disabled. It is a higher-risk action, not offered.
- **Planned / Coming later:** Insights & Risk and RenOrisX AI are cards
  only; nothing behind them.
- **Platform overview figures:**
  - real: Managed workspaces (`/workspaces`) and Active migrations
    (non-terminal `/migrations`);
  - "— · not reported": Active policies, Open violations and Archived data.
    Nothing is fabricated.
- **Workspace warning:** `WorkspacePolicyWarning` is previewed in the
  Violations tab. It is **not** injected into the live Manage Workspace
  page, because there is no real breach data to feed it.

## F. Untouched, and the two additive hooks

- **Untouched:** every existing page, view, API, backend service, database,
  authentication setting and Classic screen.
- **Hook 1:** `AppShell` (both themes) accepts an optional `initialView`, and
  `ThemedApp` passes `?view=`. Without the parameter, behaviour is identical.
- **Hook 2:** the Modern top bar has a small "RenOrisX Home" link to
  `/platform`, the persistent way back to the launcher. Classic has no link,
  pending approval.

## G. Database migrations

**None.** No schema change is needed for a UI-only POC. When the policy
engine is built, it will need tables for policies, scope groups, criteria,
violations, remediation history and notification settings, designed then.

## Policy model (for the engine later)

```
POLICY → SCOPE (ScopeGroup) → RULES → DETECTION → ACTION → NOTIFICATION → SCHEDULE
```

- **Scope ≠ rule.** A ScopeGroup is reusable: "GA SharePoint Sites" means
  site name begins with `GA-`, excluding locked sites (ReadOnly, NoAccess).
  Criteria are a discriminated union: site URL or name pattern, division,
  department, template, selected sites or containers, managed attribute.
- **Access sources:** direct, SharePoint group, Microsoft 365 group, Entra
  group (with nested chain). The violation shows the path.
- **Remediation modes:** report only · owner review · automatically remediate
  **direct** membership.
  - Group-derived access is never removed from SharePoint automatically; the
    group is reviewed.
  - Automatic Entra group modification is off by default and not offered.

## Future: role-aware experience (documented, not implemented)

- **End user: Self-Service Portal.** Create Workspace, Manage My Workspace,
  external sharing and guest requests, migration and archive requests, My
  Requests, My Approvals. No tenant-wide policy, violations, configuration
  or reports.
- **Administrator: Administration Portal.** Workspace Governance, Policies &
  Compliance, Scope Groups, Violations, Migration and Archive
  administration, Insights & Risk, Configuration, Reports, Jobs, AI
  administration.
- **Roles:** Platform Admin, Governance Admin, Migration Admin, Workspace
  Owner, Approver, End User.
- **Flow:** Entra ID sign-in → determine the RenOrisX role → render the
  authorised experience.

**Security principle:** role-aware navigation must never rely on hiding menu
items. The API must enforce every permission; UI visibility is not a security
boundary.

## Regression risk

- **Low.** Only new routes and files were added, plus the two hooks above.
- **Verified:** `tsc` and `pnpm check:design` pass; `pnpm build` and the E2E
  suite (Workspace Governance, Migration, Manage Workspace) are re-run before
  reporting.
- **Theme:** platform pages force the Modern look (`data-ui="modern"`) while
  open. Returning to `/` restores the user's chosen theme.
