# Governance Reports: implementation readiness (prepared 24 December 2026)

Prepared so work can start as soon as the customer demonstrations are complete. Nothing in this
document has been carried out on UAT or Production.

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
| Migrations 0026, 0027 and 0028 approved for CloudAventa UAT | **Approved, 24 Dec 2026, to apply after the demonstrations** |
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
| Workspace Governance dashboard | Screens, charts, drill-downs, columns, exports, schedule/refresh; both themes; browser tests; timing at 15k | 30 December 2026 |
| UAT release of Workspace Governance | Fresh UAT-only dump, 0026–0028, UAT image deploy, signed-in check | Half a day after migration approval, on or after 31 December 2026 |
| Guest User Governance dashboard | Screens, charts, drill-downs, columns, exports; both themes; browser tests | 5 January 2027 |
| UAT release of Guest User Governance | UAT image deploy (no further migration) | 6 January 2027 |
| Final validation | 15k and 30k timing, tenant isolation, both themes, signed-in walkthrough | 7 January 2027 |

The earliest signed-in UAT start for Workspace Governance is **31 December 2026**. It also needs the customer
demonstrations completed and the migration approved by then. Otherwise UAT starts half a day after approval.
The optional guest lifecycle correction (`guest-inactivity-consistency-findings.md`) adds about one day, on
its own branch, if approved.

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
