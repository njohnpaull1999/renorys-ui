# Workspace Governance Report and Guest User Governance Report: findings and proposed design

**Status:** design decisions taken 23 December 2026 (§9). Mock-ups await approval; nothing is implemented, and no existing behaviour changes.
**Date:** 23 December 2026. **Branch:** `feature/renspace-v1` (UAT demonstration release).

## 1. What was previously agreed

The development log, the documentation backlog and the specification contain no requirement under
the names *Workspace Governance Report* or *Guest User Governance Report*. They are new names for
requirements agreed in pieces:

| Source | Requirement |
|---|---|
| Spec §13 *Governance monitoring and reporting* | Compact summaries, with drill-down for authorised administrators, of:<br>– workspaces due for renewal, overdue, locked, with invalid owners, or orphaned;<br>– guests due for renewal, with invalid sponsors, or disabled;<br>– failed enforcement actions;<br>– pending remediation tasks.<br>Don't duplicate dashboard components. |
| Spec §14 *Architecture, scalability and security* | Incremental processing, indexed queries, asynchronous jobs, batching, retries that respect Microsoft's request limits, and actions that are safe to repeat. At least 10,000–15,000 workspaces and large guest populations. |
| 19 Dec, §21 *Administration and monitoring* | Service Administrators view:<br>– upcoming, pending and overdue renewals;<br>– locked workspaces;<br>– disabled guests;<br>– notification history;<br>– renewal and recertification history;<br>– failed enforcement.<br>With filters and search. |
| 19 Dec (corrections), §4 *Service Administrator Portal* | A central Workspace Renewal and Ownership view (columns as built, §2.1). Reuse the inventory, with no duplicate inventories. |
| 22 Nov, Phase 11 and production safety | – No tenant-wide Graph calls on page load.<br>– Indexed database reads, server-side paging and search.<br>– Bounded background work.<br>– No repeated Graph calls, N+1 queries or redundant database work.<br>– Daily discovery can be switched off in Settings.<br>– Target p95 under 500 ms for paged queries. |

These all carry forward. Three requirements are new in this request:
- the two reports by name;
- including Entra guests that RENORYS doesn't govern, for reporting only;
- an explicit **overnight** refresh. Today's jobs run every 15 minutes, every 6 hours or daily, but none at a fixed night-time window.

## 2. What already exists

### 2.1 Pages

| Page | What it already gives a report | Limits |
|---|---|---|
| **Administration → Workspace Renewal & Ownership** (`workspace-oversight-page.tsx`, `workspace_oversight_service`) | – One row per governed workspace: name, URL, type, division, classification and label, external sharing, Primary and Secondary owners, owner validity, last and next renewal, renewal status, invalid-user count, lock status and reason.<br>– Counters, filters and paging.<br>– Drill-down with lock history.<br>– Audited actions.<br>– **Reads RENORYS records only, never Microsoft 365, when the page loads.** | – No export.<br>– No activity, storage, membership, guest, permission or violation columns.<br>– Renewal and ownership focus only. |
| **Guest Users** (scope *all* for administrators) | Every guest that RENORYS governs: sponsors, invitation state, Entra account state, renewal dates and history, filtered by status. | – Governed guests only.<br>– No export.<br>– Lists every record in one response (no server-side paging). |
| **Guest Access** (administrators: every workspace) | Workspaces holding guests, each guest's access and how they hold it, from the latest permission scan. | Built around each workspace, not each guest. |
| **All Requests** | Every request, with filters and **CSV export**. | Requests only. |
| **Identity & Roles → Users** | Directory users (members **and guests**) with paged search and **CSV export**. | No guest-specific columns. |
| **Unique Permissions** | **Excel export** from stored scan results (group snapshots); no Microsoft 365 calls during export. | Per workspace. |
| **Audit**, **Policy Violations**, **Certifications**, **Access Reviews** | History, violations and review state. | Separate pages. |

### 2.2 Data RENORYS already stores

| Data | Where | Kept fresh by |
|---|---|---|
| Registered workspaces with type, division, classification, label and lifecycle | `workspaces`, `inventory_sites` (0023, 0025) | Creation and registration; the daily discovery, if switched on |
| Last content activity | `workspaces.last_activity_at` (0011) | Background read; **skips archived** workspaces |
| Deleted or archived state | `workspaces` | `tenant_sync` on a schedule |
| Owner validity | `owner-validity` records | Lifecycle pass, at most every 24 h (`OWNER_CHECK_HOURS`) |
| Lock reasons and history, *Lock pending* | `workspace-lock` records | Lifecycle pass |
| Who can access what | `permission_scans`, `site_grants`, `sp_groups`, `sp_group_members`, `permission_scan_scopes`, group snapshots | Permission scans |
| Violations, certifications, approvals | `policy_violations`, `certifications`, `approvals` | Policy evaluation and workflows |
| History | `audit_events`, `notifications` | Every action |
| **Every Entra user, including guests** (id, name, UPN, mail, department, job title, `userType`, enabled) | `principals` (0024) | **Directory sync every 6 h** (`RENORYS_DIRECTORY_SYNC_HOURS`): a full pass, 999 per page |
| Governed guests: sponsors, invitation, account state, renewal | `guest-identity` records | Guest lifecycle pass |

**Non-RENORYS guests are already in the database**, through the directory sync. What's missing for them:
- invitation state (`externalUserState`);
- created date;
- company;
- sponsors from Entra;
- last sign-in.

### 2.3 Background processes

| Process | Interval | Locked workspaces |
|---|---|---|
| Lifecycle pass (renewals, sponsors, escalation, owner checks) | 15 min; owners every 24 h | Records the lock; never reads the site |
| Directory sync | 6 h | Not applicable |
| Tenant sync (presence, archive state) | Scheduled | Reads Microsoft 365 Archive state only |
| Daily site discovery | Daily, switchable in Settings | — |
| Last-activity read | Background | Archived workspaces are skipped |

On UAT (minimum 0 replicas) these run only while the API is awake. A night-time job **will not run on
UAT unless something wakes the API**. Production's Function App runs its jobs on timers (`function_app.py`).

### 2.4 Exports

- **CSV:** users, licence consumption, all requests and identity users (`administration.py` `_csv`, every export audited).
- **Excel:** Unique Permissions, from stored data; `office_export.py` writes the file without any third-party library.

Both can be reused as they are.

## 3. Gaps against the requested reports

1. **No report pages.** The renewal and ownership view is the nearest; it isn't a full governance report and has no export.
2. **No report data layer.** Each page works out its figures on request:
   - the oversight page goes through every governed workspace;
   - Guest Users goes through every guest record.

   That's acceptable at UAT size. At 10,000–15,000 workspaces and large guest populations, a report needs **pre-computed, indexed rows**, refreshed overnight, with the time of the last refresh shown.
3. **Guests outside RENORYS** aren't reported anywhere except as plain directory users.
4. **No overnight schedule.** The existing jobs run at intervals, not in a fixed night-time window.
5. **The directory sync is a full pass every 6 h.** Graph's delta query (`/users/delta`, `User.Read.All`, already granted) would make it incremental: only changed users after the first run.
6. **No storage, file-count or site-activity figures across the estate.** One daily Microsoft 365 usage report (`getSharePointSiteUsageDetail`, `Reports.Read.All`, already granted) returns them for **every site in one call**, with no per-site requests.
   - Caveat: if the tenant hides user and site names in reports (Microsoft 365 admin centre → Org settings → Reports), sites come back unnamed. Rows are matched by site id, so this still works, but the setting should be checked.
7. **No guest last sign-in.** It needs `AuditLog.Read.All` (and Entra ID P1/P2, included in E5). The app **does not hold it** today.
8. **Locked workspaces.** A site locked to *NoAccess* refuses every read, including RENORYS's own. Today nothing tries, which is right. The report must say so: last known values with their date, marked *Locked — not refreshed*. A *ReadOnly* lock can still be read.
9. **No report-specific permission for guests.** Guest administration uses `workspace.inventory.manage`. `workspace.reports.view` (Workspace Governance Reviewer, Reports Reviewer) exists for read-only workspace reports.

## 4. Permissions

### RENORYS (RBAC)

| Report | Proposal |
|---|---|
| Workspace Governance Report | `workspace.reports.view`, which already exists. Service Administrators hold it; Workspace Governance Reviewers and Reports Reviewers also gain the report, read-only, within their scope. |
| Guest User Governance Report | **Decision needed:**<br>– a new `guest.reports.view` permission, added to the same reviewer roles; or<br>– reuse `workspace.reports.view`.<br>Either way it's read-only. Actions stay on the existing pages under their existing permissions. |
| Export | Same permission as viewing; every export audited (existing pattern). |

Division scoping follows the existing scope rules: an administrator scoped to a division sees only that division's rows.

### Microsoft Graph and SharePoint

| Need | Permission | Status |
|---|---|---|
| Guests: list, invitation state, created date, company | `User.Read.All` | **Held** |
| Incremental directory changes (`/users/delta`) | `User.Read.All` | **Held** |
| Guests' Entra sponsors | `User.Read.All` | **Held** |
| Guests' group memberships | `GroupMember.Read.All` (or the held `Group.ReadWrite.All`) | **Held** |
| Site storage, file count, last activity (daily report) | `Reports.Read.All` | **Held** |
| Site lock state | SharePoint admin, already used by `site_lock` | **Held** |
| **Guests' last sign-in** (`signInActivity`) | `AuditLog.Read.All` | **Not held: needs your approval.** Optional; without it the column is left out. |

No new SharePoint permission and no write permission are needed.

## 5. Proposed design

### 5.1 Data and refresh (performance requirements kept)

- **Report rows in the database.** Two new tables, one row per workspace and one row per guest, holding the columns shown in the reports, indexed for filtering, sorting, search (`pg_trgm`, as the directory already uses) and keyset paging. There's no live Microsoft 365 call when a report is opened, filtered or exported.
  - Creating the tables needs a migration, which needs **your separate approval** and won't run before the demonstrations.
- **Overnight refresh** at a configurable time (default 02:00 UK), one process at a time (`records.lock`), safe to run twice.
  1. Directory delta: changed users only.
  2. One Microsoft 365 usage report download for every site.
  3. Rebuild the rows whose source changed since the last run, using RENORYS records already held (owner validity, locks, renewals, scans, violations, guest identities). These are database reads only.
  4. Record the run's time, row counts and failures.
- **Incremental by design:**
  - only users returned by the delta;
  - only workspaces with a changed record or a new usage figure;
  - everything else is left alone.
  - A full rebuild is a separate administrator action, rate-limited.
- **No unnecessary Graph calls:**
  - no per-site or per-guest Microsoft 365 reads, except to fill in a guest's Entra sponsors when a guest first appears or changes;
  - the usage report and the delta replace thousands of single requests.
- **Locked workspaces:**
  - *NoAccess* sites aren't read; their row keeps the last known values with *as at* dates, marked *Locked — not refreshed*;
  - lock status and reasons come from RENORYS's lock records;
  - *Lock pending* is shown separately from locks in force.
- **Archived and deleted** workspaces keep their last values, flagged as such, and are excluded from activity figures (as now).
- **UAT:** the API scales to zero and has no timer, so the job would run when the API is next awake after 02:00. Production's Function App already runs timer jobs (`function_app.py`), and the overnight job would be one more.
- **Switch:** a Settings switch for the overnight refresh, off by default, as with daily discovery.

### 5.2 Where it sits

Administration → a new **Reports** heading, with two entries:
- **Workspace Governance Report**
- **Guest User Governance Report**

Both themes. The existing pages stay unchanged; the reports link to them for any action.

### 5.3 Workspace Governance Report (wireframe)

```
Administration › Reports › Workspace Governance Report
Data as at 02:14 today · next refresh tonight 02:00 · 1,284 workspaces        [Export ▾ CSV | Excel]

┌───────────┐┌───────────┐┌───────────┐┌───────────┐┌───────────┐┌───────────┐┌───────────┐
│ Workspaces││ Renewal   ││ Overdue   ││ Invalid   ││ No valid  ││ Locked    ││ Policy    │
│   1,284   ││ due 30d 42││    7      ││ owner  12 ││ owner   3 ││  5 (+2 p) ││ violat. 19│
└───────────┘└───────────┘└───────────┘└───────────┘└───────────┘└───────────┘└───────────┘
 (each tile filters the table)

[Search name or URL]  Division ▾  Type ▾  Classification ▾  Status ▾  Owners ▾  Lock ▾  Sharing ▾  Inactive ▾  [Clear]

 Name ▲            Type   Division  Class.   Owners (P / S)          Renewal      Lock     Guests  Storage  Last activity
 GA-Horizon-CONF   Team   Finance   Conf.    C. Aventa / J. Smith ✓  Due 14 Jan   —        2       1.2 GB   3 days ago
 IT-Alpha-INT      Site   IT        Intern.  A. Rahman ✕ / —        Overdue 9d   Locked*  0       0.4 GB   as at 2 Dec
 …                                                                                    * NoAccess — not refreshed
                                                                       ‹ 1 2 3 … ›  50 per page
```

**Drill-down** (a side panel; the row stays selected):

- **Summary:** URL, type, template, created by and on, registered by, classification and label, external sharing.
- **Ownership:** Primary and Secondary, validity, when last checked, open replacement tasks.
- **Renewal:** policy, last and next renewal, status, history (last 10).
- **Lock:** status, reasons, in force or pending, history.
- **Access:** members, owners, visitors, guests and unique-permission counts, from the last scan, with its date.
- **Activity and storage:** last activity, storage, file count (usage report date).
- **Compliance:** open violations, last certification and access review.
- **Links:** *Open in Workspace Renewal & Ownership*, *Manage Workspace*, *Unique Permissions*, *Audit*. Every action happens on those existing pages.

### 5.4 Guest User Governance Report (wireframe)

```
Administration › Reports › Guest User Governance Report
Data as at 02:14 today · next refresh tonight 02:00 · 3,410 guests                [Export ▾ CSV | Excel]

┌──────────┐┌──────────┐┌──────────┐┌──────────┐┌──────────┐┌──────────┐┌──────────┐┌──────────┐
│ Guests   ││ Governed ││ Not gov. ││ Pending  ││ Disabled ││ Renewal  ││ Invalid  ││ No sign- │
│  3,410   ││ by REN.  ││ (Entra)  ││ accept.  ││   41     ││ overdue  ││ sponsor  ││ in 90d * │
│          ││   612    ││  2,798   ││   88     ││          ││   9      ││   14     ││   702    │
└──────────┘└──────────┘└──────────┘└──────────┘└──────────┘└──────────┘└──────────┘└──────────┘
                                         * only if AuditLog.Read.All is approved

[Search name, email, company]  Source ▾ (RENORYS | Entra only)  Status ▾  Invitation ▾  Sponsor ▾  Domain ▾  Renewal ▾

 Name           Email / domain        Source       Account   Invitation  Sponsors (P / S)       Renewal     Workspaces
 Jane Doe       jane@contoso.com      RENORYS      Enabled   Accepted    C. Aventa / J. Smith   Due 2 Feb   3
 Bob Lee        bob@fabrikam.com      Entra only   Enabled   Pending     (Entra: A. Rahman)     —           1
 …
```

**Drill-down:**

- **Identity:** name, email, domain, company, created, invitation state and date, account state, last sign-in (if approved).
- **Governance:**
  - *governed*: sponsors, their validity, renewal policy and dates, renewal history, disable and re-enable history, plus a link to *Guest Users*;
  - *Entra only*: labelled **"Not governed by RENORYS — shown for reporting only"**. Entra sponsors, if any. **No actions.**
- **Access:** workspaces and groups where the guest holds access, from stored scans and group snapshots, with their dates, plus a link to *Guest Access*.
- **History:** RENORYS audit events for this guest.

### 5.5 Export

CSV and Excel, of the **current filter**, from the report rows (no Microsoft 365 calls), audited, with the *as at* time in the file. This reuses `_csv` and `office_export`.

## 6. Proposed phases (each needs your go-ahead; none before the demonstrations)

| Phase | Content | Changes existing behaviour? |
|---|---|---|
| **0** | This review | No |
| **1. Data foundation** | – Report tables (migration, which needs **separate approval**).<br>– Overnight job behind a Settings switch, off by default.<br>– Directory delta, usage report, incremental rebuild, run history.<br>– Benchmark at 15,000 workspaces and 20,000 guests (synthetic, local). | No. The existing 6-hourly directory sync stays; the delta runs alongside it. |
| **2. Workspace Governance Report** | Page, tiles, filters, drill-down, CSV/Excel export, both themes, e2e tests | No (a new menu entry) |
| **3. Guest User Governance Report** | Page, including Entra-only guests read-only; drill-down; export | No |
| **4. Optional: last sign-in** | `AuditLog.Read.All`, **only if you approve the permission** | Permission change |
| **5. Validation and release** | Signed-in UAT validation, documentation, then production **only with your explicit approval** | — |

## 7. Decisions needed from you

1. **Navigation:** two entries under Administration → Reports (proposed), or one *Governance Reports* page with two tabs?
2. **Guest report permission:** a new `guest.reports.view`, or reuse `workspace.reports.view`? Should Workspace Governance Reviewers and Reports Reviewers see the reports, or only Service Administrators?
3. **Last sign-in:** approve `AuditLog.Read.All`, or leave the column out?
4. **Refresh:** overnight time (proposed 02:00 UK). May administrators run a rate-limited manual *Refresh now*?
5. **Export:** CSV and Excel (proposed), or one of them?
6. **Trends:** keep nightly counts for 12 months to show trends, or current state only?
7. **Timing:** start Phase 1 after the demonstrations, with the migration approved at that point?

## 8. Not changed by this review

No code, setting, permission, database, UAT or production change was made. Read-only checks:
- the app's granted Microsoft Graph application permissions;
- repository files;
- earlier requirement messages.

## 9. Decisions taken (23 December 2026)

The product owner answered §7. The consolidated requirements are now Part 7 of
`docs/specs/RENSPACE-V1-SPECIFICATION.md`.

1. **Navigation:** one **Reports** menu under Administration, with two tabs: Workspace Governance and Guest User Governance.
2. **Permissions:** separate report permissions, Service Administrators only at first, enforced by the API.
3. **Last sign-in:** required, including inactivity duration and a configurable threshold (120 days by default).
   - Permission and licensing were confirmed first (Part 7 §3): `AuditLog.Read.All` plus Entra ID P1/P2.
   - **Consent has not been requested.**
   - Missing data is shown as *No sign-in data*, never as inactive.
4. **Refresh:** 02:00 UK by default, configurable, with a controlled manual refresh.
5. **Export:** CSV and Excel. The table also has configurable columns, search, filters and sorting.
6. **Trends:** 12 months of aggregated daily counts, with no duplicated records.
7. **Scale:** validated at 15,000 workspaces or more; scalability to 30,000 assessed.
8. **Dashboards:**
   - donut charts for classification and for guest coverage;
   - bar charts for issues, renewal status and inactivity;
   - trend lines;
   - clickable tiles and segments that filter the table.

   All come from the one pre-computed dataset.
9. **Mock-ups:** https://claude.ai/artifact/UxoatJMHgYzwXBoSEyPJDL (illustrative data). Awaiting approval before Phase 1.

Still needing separate approval: the database migration (Phase 1), the `AuditLog.Read.All` consent (Phase 4) and any production change.

## 10. Refinements and validation (23 December 2026)

See specification Part 7, addendum A, for the full text and the validation table. In summary:

**Mock-ups updated** (same link). They now show:
- the refresh schedule setting (02:00 default);
- one refresh at a time, with a per-tenant manual limit;
- the last successful refresh time for locked workspaces;
- an Export menu for filtered results or the complete report, in CSV or Excel;
- compliance-percentage trend charts;
- the guest report's *sign-in data not available* state, through the "Preview sign-in data" switch;
- Entra-only guests stated as reporting only.

**Validation:**
- `signInActivity` can't be used with `/users/delta`.
- Filtering on `lastSuccessfulSignInDateTime` alone works, so the nightly sign-in read can be incremental.
- Missing sign-in data comes back as an absent value.
- An exact timestamp check against a fresh guest sign-in is still to be done in UAT.

## 11. Approval and migration confirmation (23 December 2026)

- The architecture and refresh approach are approved, subject to final visual approval of the
  mock-ups. Requirements added are in specification Part 7, addendum B.
- Phase 1 migration (0028) is approved in principle. Safety, rollback, tenant isolation and
  performance were tested on a throwaway database; results and the decisions still needed are in
  `governance-reports-migration-safety.md`.
- Mock-ups updated: the report filters sit above the tiles and drive every tile, chart, trend and the
  table; guest states (pending invitation, no sign-in recorded, not available, inactive, active) are
  shown separately.
- Not done: implementation, migration on UAT, permission requests (`AuditLog.Read.All` deferred),
  UAT deployment, production.

