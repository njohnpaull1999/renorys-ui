# Governance Reports: implementation readiness (prepared 24 December 2026)

Prepared so work can start as soon as the customer demonstrations are complete. **Update, 24 December
2026:** with the product owner's approval, migrations 0026–0028 were applied to CloudAventa UAT and the
Workspace Governance Report was deployed there (see *UAT deployment record*). Production is untouched.

## Priorities

1. **Workspace Governance dashboard.**
2. **Guest User Governance dashboard.**

The demonstrations cover Workspace Governance, Guest User Governance and Archive & Restore. The
customer-facing **Migration module** keeps its existing functionality with no further development.
Database migrations 0026–0028 are internal technical changes, unrelated to that module.

## Conditions before starting

| Condition | Status |
|---|---|
| Customer demonstrations completed | Waiting |
| Visual approval of the mock-ups (Design canvas `UxoatJMHgYzwXBoSEyPJDL`; screenshots in `governance-reports-mockups/`) | Waiting |
| Migrations 0026, 0027 and 0028 approved for CloudAventa UAT | **Approved and applied to UAT, 24 Dec 2026** (the product owner brought UAT forward, before the demonstrations finish) |
| `AuditLog.Read.All` | **Not requested or granted.** Needs separate approval. Until then sign-in figures show as *not available*. |
| Production deployment | Needs separate approval |

## Safeguards (approved conditions)

- A fresh UAT-only `pg_dump` of `renorys_uat` immediately before applying.
- No change to Production (`neondb`) or to shared Neon infrastructure: no branch, restore, role,
  grant or project setting.
- The tested rollback (`alembic downgrade 0025`) and dump restore stay in place.
- The overnight reporting refresh is disabled by default for every tenant.
- The demonstration release is untouched until the demonstrations are complete.
- The agreed performance, tenant isolation, filtering, charting, drill-down and export
  requirements are retained (specification Part 7 and addenda A and B).

## Runbook: applying 0026–0028 to CloudAventa UAT (after the demonstrations)

0028 is prepared on branch `feature/governance-reports`. It is not on the demonstration branch, so
no `alembic upgrade head` there can pick it up.

1. **Confirm the target.** Read the UAT URL from the `database-url` secret of
   `ca-renorys-uat-api`, never from a Production setting. Stop unless it contains `/renorys_uat?`.
   Never print it.
2. **Back up.** Run `pg_dump -Fc` of `renorys_uat` with a `postgres:18` container into
   `C:\Users\renjp\RENORYS-UAT-backups\uat-<date>\`. Also record `select version_num from
   alembic_version` (expect `0025`) and row counts.
3. **Apply, one revision at a time**, from `services/api` on `feature/governance-reports`:
   `alembic upgrade 0026`, then `0027`, then `0028`. Check `alembic_version` after each.
4. **Check:**
   - all indexes are valid;
   - row counts of the existing tables are unchanged;
   - the API `/health` returns 200;
   - signed-in UAT smoke checks pass for Workspaces, Guest Access, Unique Permissions and
     Archive & Restore.
5. **Roll back if needed:** `alembic downgrade 0025` against the same URL (tested). If that is not
   possible, restore the dump into `renorys_uat` only
   (`pg_restore --clean --if-exists`).
6. **Record** every step in `docs/development-log.md`.

A validated rehearsal of steps 2–5 on an isolated copy of UAT is in
`governance-reports-migration-safety.md` §13.

## Implementation plan (after visual approval)

Each phase is committed locally and validated on CloudAventa UAT, signed in. Automated local tests
alone don't count as ready.

1. **Data and refresh.**
   - Report tables (0028).
   - The refresh service: incremental, paginated and resumable. It retries 429/5xx and records
     *partial* runs. The watermark advances only after full success.
   - One refresh per tenant at a time. Off by default.
   - Daily counts kept for 12 months.
   - Guest sign-in step: skipped and marked *not available* without `AuditLog.Read.All`.
2. **API.**
   - Separate report permissions (Service Administrators only), enforced by the API.
   - Dashboard, page, search, filter, sort and trend endpoints, all reading the report tables
     under the same filters.
   - Streamed CSV and Excel exports, audited.
3. **Workspace Governance dashboard:**
   - tiles;
   - classification, issues, renewal and Unique Permissions scan results (Complete, Capped,
     Failed, Not scanned);
   - trends and compliance %;
   - table, details panel, schedule, refresh and export;
   - both themes.
4. **Guest User Governance dashboard:**
   - tiles;
   - coverage, sign-in activity (Active, Inactive, Pending invitation, No sign-in recorded, Not
     available), renewal, trends;
   - table, details panel and exports;
   - both themes.
5. **Validation:**
   - performance at 15k (p95 < 500 ms), assessed to 30k;
   - tenant isolation tests;
   - signed-in UAT walkthrough in both themes.

## Delivery timeline (updated 24 December 2026)

Phases 1 (data and refresh) and 2 (API) are complete and committed locally. Workspace Governance goes to UAT
first, without waiting for Guest User Governance.

Working days exclude 25, 28 December (Boxing Day substitute) and 1 January.

| Step | Work | Ready (local, tested) |
|---|---|---|
| Workspace Governance dashboard | Screens, charts, drill-downs, columns, exports, schedule/refresh; both themes; browser tests; timing at 15k | **Done** 24 December 2026 |
| UAT release of Workspace Governance | Fresh UAT-only dump, 0026–0028, UAT image deploy, signed-in check | **Deployed** 24 December 2026 (`1605179`); signed-in UAT check waiting for the product owner |
| Guest User Governance dashboard | Screens, charts, drill-downs, columns, exports; both themes; browser tests | **Done locally** 24 December 2026 (`62ddec5`) |
| UAT release of Guest User Governance | UAT image deploy (no further migration) | On approval, after the Workspace report's signed-in UAT check |
| Final validation | 15k and 30k timing, tenant isolation, both themes, signed-in walkthrough | 7 January 2027 |

The earliest signed-in UAT start for Workspace Governance is **31 December 2026**. It also needs the customer
demonstrations completed and the migration approved by then. Otherwise UAT starts half a day after approval.
The optional guest lifecycle correction (`guest-inactivity-consistency-findings.md`) adds about one day, on
its own branch, if approved.

## UAT deployment record (24 December 2026)

Approved by the product owner on 24 December 2026. Production, its settings and the shared Neon
infrastructure were not touched.

| Step | Result |
|---|---|
| Target check | UAT URL read from the `database-url` secret of `ca-renorys-uat-api`; contains `/renorys_uat?` (not printed) |
| Backup | `C:\Users\renjp\RENORYS-UAT-backups\uat-20261224\renorys_uat-20261224-pre-0026-0028.dump` (`pg_dump -Fc`, postgres:18). Alembic `0025`; 36 tables, 3,291 rows; `pg_restore --list` reads 37 table-data entries. Row counts and checksums in `pre-sums.txt` |
| Rehearsal | The dump restored into a local throw-away container: 0026 → 0027 → 0028, downgrade to 0025 (data and schema identical to the original), re-upgrade. All passed with the final committed 0028 |
| Apply | `alembic upgrade 0026`, `0027`, `0028` against UAT, one at a time; `alembic_version` checked after each. Now `0028` |
| Integrity | Row counts of every existing table unchanged; 0 invalid indexes; the four `report_*` tables and `permission_scan_scopes` present and empty of report rows. Two checksums (`workspaces`, `inventory_sites`) moved during the window because UAT's own background reconciliation was writing at the same time (`last_reconciled_at` 10:53 UTC); the rehearsal on the identical copy showed the migrations change no existing data |
| Deploy | `deploy/uat/deploy-uat-image.sh 1605179`: `ca-renorys-uat-api--0000065` and `ca-renorys-uat-web--0000060`, both Healthy, 100% traffic. No setting or secret changed |
| Smoke | `/health` 200; `/api/v1/reports/*` 401 without a token (the `X-Polaris-User` header is ignored: `AUTH_MODE=required`); start-up log clean, no errors |
| Refresh | Off: no `report-settings` record, 0 refresh runs. The first refresh is the product owner's, from the page |
| Existing functionality | The previous release (`27c8184`) and the new one were run against the migrated copy, signed in with the header, for 16 read-only pages (My Workspaces, Workspaces, Renewal tasks, Guests, Guest approvals, Policy violations, Permission scans, Administration overview, Audit, Requests, Archive demonstration inventory and others): the same status and the same number of items from both |

**Where to find it on UAT:** sign in as a Service Administrator (on UAT, the CloudAventa administrator
account), then **Administration › Reports**, under *Workspace administration*, below *Workspace Renewal &
Ownership*. The same place in the Classic theme. Other people neither see it nor get data from it.

**Signed-in UAT checklist (Workspace Governance)**
1. Reports opens; *Not refreshed yet* shows; the schedule dialog shows *Refresh every night* **off**.
2. Select **Refresh now**. The status moves to running and then shows *Data as at …*. A second refresh
   within the hour is refused with the time it becomes available.
3. Total workspaces matches *Workspace Renewal & Ownership*; overdue and due-in-30-days match its renewal
   figures.
4. Select a tile, a donut segment and a bar: the table narrows to the same count; select again to clear.
5. Division and Type filters change every tile, chart and the table together.
6. Open a row: the panel shows Summary, Ownership, Renewal, Lock, Access, Activity and Compliance. The
   buttons open *Workspace Renewal & Ownership* and *Audit*.
7. Unique permissions: workspaces never scanned show *Not scanned*, never *0*.
8. Columns: add and remove one; reload; the choice is remembered.
9. Export the filtered CSV and the complete Excel workbook (Summary and *Trends (12 months)* sheets).
   Both appear in *Audit*.
10. Classic theme: repeat 1, 4 and 6.
11. As someone who isn't a Service Administrator: no Reports menu item.
12. Storage and activity: if blank after the refresh, the run notes say whether the Microsoft 365 usage
    report couldn't be read (Reports.Read.All) or site names are concealed. Nothing is requested.

**Performance on UAT:** the API logs every request's duration by route (`renorys.request_timing`, no
person or query string). After the first signed-in session the `/api/v1/reports/*` timings are read from
the UAT logs and recorded in the acceptance tests (F1). An Azure CLI token for the UAT API isn't
available without a consent change, so none was sought.

**Rollback (in order of preference; none needed so far)**
1. **Application only, no data loss:** `deploy/uat/deploy-uat-image.sh 27c8184`, leaving the schema at
   0028. `27c8184` already handles 0026 and 0027 and never reads the report tables. Tested on 24 December
   against the migrated copy (identical results to the new release). Report data stays for a re-deploy.
2. **Schema downgrade:** after step 1, `alembic downgrade 0025`. Drops only what 0026–0028 add (report
   rows, daily counts and the indexed scan detail; the previous release then reads its scan preview,
   and a rescan restores full detail). Tested on the copy.
3. **Restore:** `pg_restore --clean --if-exists` of the 24 December dump into `renorys_uat` only. Loses
   UAT changes made after 10:51 UTC on 24 December; last resort.

## Guest User Governance on UAT (24 December 2026)

The product owner completed the Workspace report's UAT testing and approved the Guest report's release.
Deployed as `58d9c33` (API `ca-renorys-uat-api--0000066`, web `ca-renorys-uat-web--0000061`), image only: no
migration, setting or permission change. The overnight refresh stays off (`enabled=false`), automatic guest
disabling and deletion stay off, and AuditLog.Read.All is not requested. The access correction `3b0fbb2`
followed the same day; it carries the Guest report unchanged.

**Signed-in UAT checklist (Guest User Governance)**, as the Service Administrator, Administration › Reports ›
*Guest User Governance*:
1. Select **Refresh now** (or use the last refresh); *Data as at …* updates.
2. A banner says sign-in data isn't available (AuditLog.Read.All deferred). *Inactive* and *No sign-in
   recorded* show "—" and can't be selected; no guest is shown as inactive.
3. *Governed by RENORYS* and *Entra only* add up to the total; the governed count matches Guest Users.
4. *Pending invitation* matches the guests still awaiting acceptance in Guest Users.
5. Select a tile, the coverage donut segment and a renewal bar: the table narrows to the same count;
   select again to clear.
6. Source and Account filters change every tile, chart and the table together. With Account = Disabled,
   disabled guests show *Disabled* in the Account column, apart from their sign-in activity.
7. Change the inactivity threshold to 90 and 180 days: the labels follow; nothing becomes inactive while
   sign-in data isn't available.
8. Open a governed guest: Summary, Sign-in (Last successful sign-in shows *Not available*, never the
   creation date), Sponsors, Renewal and Workspace access. *Open in Guest Users* opens that page.
9. Open an Entra-only guest: "reported, not managed"; Entra sponsors; *Open in Guest Access*.
10. Columns: change and reload (remembered). Export the filtered CSV and the complete Excel workbook
    (Summary and *Trends (12 months)* sheets); both appear in Audit.
11. Classic theme: repeat 2, 5 and 8.
12. Schedule: *Refresh every night* is still off.

**UAT timings (Workspace report, product owner's session, 24 December, from the request-timing log)**

| Request | Calls | Median | Slowest | Database statements |
|---|---|---|---|---|
| Dashboard | 18 | 368 ms | 795 ms | 3 (7 on a new connection) |
| Table page | 30 | 125 ms | 711 ms | 1 (5 on a new connection) |
| Trends | 18 | 130 ms | 691 ms | 1 |
| Status | 7 | 675 ms | 1,025 ms | 5–6 |

Each statement from the UAT API to Neon costs about 60–130 ms, whatever the query, so time follows the
number of round trips. The two slowest calls were the first on fresh database connections. For comparison,
in the same log My Workspaces took 145–1,380 ms and Workspace Renewal & Ownership 916–1,179 ms. Steady-state
dashboard calls were under 400 ms; the 500 ms target is missed only on a new connection. **Proposed
follow-up (not done):** answer each dashboard and the status call with one statement, which would bring them
to about 150 ms.

## Workspace Governance: UAT release plan (target 31 December 2026; needs migration approval)

The product owner may include the reports in the customer demonstrations, so the Workspace report can go to
UAT before they finish. **Applying 0026–0028 to UAT still needs the product owner's explicit approval.**

**What changes on UAT**
- The image moves from `27c8184` to the `feature/governance-reports` commit. Between `27c8184` and the
  branch's base `611ab9d`, only documents changed. Everything else live on UAT is unchanged, including
  Archive & Restore, Migration and the demonstration modes.
- *Administration › Reports* appears for Service Administrators only. Workspace Governance is enabled; Guest
  User Governance shows as "in preparation" until its dashboard is complete.
- The overnight refresh stays **off**. The first refresh is started manually by a Service Administrator.
- No Graph permission is requested or granted. On UAT:
  - sign-in data reads *not available* (AuditLog.Read.All deferred);
  - storage and activity need Microsoft's usage report (Reports.Read.All). If that permission isn't already
    granted, the refresh records the usage report as unreadable and those figures stay empty. Everything
    else is complete.
  - If the tenant conceals site names in Microsoft 365 usage reports, storage can't be matched to sites
    either. That is a tenant setting; it is not changed here.

**Rollback point**
- Git tag `uat-rollback-pre-reports` on `27c8184`.
- Images `renorys-uat-api:27c8184` and `renorys-uat-web:27c8184` confirmed in the registry on 24 December 2026.
- Database: the fresh UAT-only `pg_dump` taken immediately before migrating (runbook above).

**Steps (after approval)**
1. UAT-only `pg_dump` of `renorys_uat`. Check the URL contains `/renorys_uat?`, then check the dump with
   `pg_restore --list`.
2. `alembic upgrade 0026`, then `0027`, then `0028`, each checked (runbook above).
3. `deploy/uat/deploy-uat-image.sh <commit>`: API and web, both Healthy.
4. Smoke checks: `/health` 200; `/api/v1/reports/status` 401 without sign-in, 403 for a non-administrator,
   `ready: true` for a Service Administrator.
5. Signed-in check in both themes: first manual refresh, tiles against Workspace Renewal & Ownership,
   drill-downs, details panel, CSV and Excel export, schedule still off.

**Rollback** (about 15 minutes)
- `deploy/uat/deploy-uat-image.sh 27c8184`.
- Then either `alembic downgrade 0025` (tested on the UAT copy) or restore the fresh dump into
  `renorys_uat`.
- Production and the shared Neon infrastructure are not touched at any step.

## Test note: the 403 seen during migration validation

On the UAT copy, `test_inventory_sort.py::SortRouteTests` returned 403. This was verified
separately on 24 December 2026:

- **On the UAT copy**, in a single client session, every sort returned **403 "You haven't been
  assigned Workspaces"**. UAT's `entitlement-config` has `enforced: true`, and the test's made-up
  user `owner@x.com` has no assignment. This is the intended fail-closed behaviour.
- **On a fresh database at head**, in a single client session, every sort returned **200** and
  `sort=size` returned **422**, as the test expects.
- **The same test on a fresh database across separate requests** gave a 500 ("Event loop is
  closed"). This is a test-harness limit: the app's database engine is reused across event loops.
  The test is written for the in-memory store and passes there.
- **Permission regression suites:** `test_entitlements`, `test_rbac`, `test_denial_audit`,
  `test_licence_seats` and `test_inventory_sort` gave 118 passed, 1 skipped (the Postgres-only
  test, which needs `INVENTORY_PG_URL`).
- **Conclusion:** no permission regression. Follow-up: give the route test its own empty in-memory
  store, so a `DATABASE_URL` in the environment can't change its result.
