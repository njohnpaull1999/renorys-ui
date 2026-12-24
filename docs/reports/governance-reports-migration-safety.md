# Governance Reports, Phase 1: migration safety, rollback, tenant isolation and performance

**Status:** for approval. The migration is approved in principle (23 December 2026), subject to this
confirmation. It is **not** in the application, **not** applied anywhere except a throwaway local
database, and **not** deployed. Requirements: specification Part 7 and addendum A. Design:
`docs/reports/governance-reports-proposal.md`.

## 1. What the migration adds

Proposed revision **`0028_governance_reports`**. It adds **four new tables and nothing else**: no
existing table, column, index or row changes.

| Table | One row per | Purpose |
|---|---|---|
| `report_workspaces` | tenant + governed workspace | Every field of the Workspace Governance Report:<br>– ownership and owner validity;<br>– renewal;<br>– lock state and reasons;<br>– access counts;<br>– classification and label;<br>– storage and activity;<br>– violations, review and certification dates.<br>It also holds the **last successful site-data refresh** (`site_data_refreshed_at`), separate from the RENORYS-field refresh, so a locked workspace shows when its site data was last read. |
| `report_guests` | tenant + Entra guest | Every field of the Guest User Governance Report:<br>– source (`renorys` or `entra`);<br>– invitation state;<br>– account state;<br>– sponsors, from RENORYS when governed, otherwise as recorded in Entra (`entra_sponsors`, never inferred);<br>– renewal;<br>– last successful sign-in, with `sign_in_data` = `present` / `none_recorded` / `not_available`;<br>– workspaces known from RENORYS scans. |
| `report_daily_counts` | tenant + report + day + metric + dimension | 12 months of aggregated **counts and compliance percentages**: overall, and by division and classification, so trends follow the same filters. Numbers only, never copies of records. Rows older than 13 months are deleted by the refresh job. |
| `report_refresh_runs` | refresh run | Status, stage, heartbeat, rows changed, error, and a `cursor` holding the next page link, the delta link and the sign-in watermark, so a failed run resumes without loss. |

History of renewals, locks and audit events is **not copied**. The drill-down reads it from the
records RENORYS already keeps.

The full SQL (upgrade and downgrade) is in the appendix. It follows the existing migrations'
conventions: explicit SQL, `if not exists`, additive, and a downgrade that drops only what it adds.

## 2. Migration safety

| Check | Result (throwaway local PostgreSQL 16, migrations 0001–0027 applied first) |
|---|---|
| Upgrade on an existing database | 0.06 s. Creating new tables takes no lock on existing tables. The `tenants` foreign keys take a brief lock on `tenants`, a very small table. |
| Upgrade run twice | No error (`if not exists`). |
| Existing tables after upgrade, downgrade and re-upgrade | Row counts unchanged for `tenants`, `workspaces`, `inventory_sites`, `app_records`, `principals`, `audit_events` and `permission_scan_scopes`. |
| Extension | `pg_trgm`, already created by 0024. |
| Application compatibility | The reporting code will check that the tables exist, and the refresh is **off by default**. An image from before or after 0028 runs against a database at either revision, as with 0026 and 0027. |

## 3. Rollback compatibility

- **Downgrade** drops the four tables (0.02 s) and nothing else. Re-upgrade afterwards succeeds.
- **What a downgrade loses:**
  - The report rows are derived data and are rebuilt by the next full refresh.
  - The **trend history** (`report_daily_counts`) can't be rebuilt. If it matters, export it before a downgrade; the complete-report Excel export includes the 12-month trend sheet.
- **Application rollback without a database rollback** is safe: earlier images ignore the new tables.

## 4. Tenant isolation

| Check | Result |
|---|---|
| Every table has `tenant_id not null references tenants(id)` | Yes. A row for an unknown tenant is **rejected** (tested). |
| Primary keys start with `tenant_id` (except the run id) | Yes. The same workspace id in two tenants is stored as two rows (tested). |
| A tenant's query never returns another tenant's rows | Tested: tenant A's queries returned none of tenant B's rows. Every report query filters on the caller's server-validated tenant, as existing repositories do. |
| Indexes | All B-tree indexes lead with `tenant_id`. The two text-search (trigram) indexes are used together with the `tenant_id` condition, as the existing directory search (0024) is. |
| One refresh at a time | A **unique partial index** (`tenant_id where status = 'running'`) makes the database refuse a second running refresh for the same tenant (tested). Another tenant can refresh at the same time (tested). The manual refresh limit is counted per tenant from this table. A run whose heartbeat stops for 30 minutes is marked failed, so a crashed run can't block refreshes forever. |
| Exports and drill-down | Read the caller's tenant rows only, and are audited. |

## 5. Performance

Synthetic data in two tenants, 45,000 workspaces and 70,000 guests in all:
- **tenant A:** 30,000 workspaces and 50,000 guests;
- **tenant B:** 15,000 workspaces and 20,000 guests;
- plus 257,664 daily-count rows (a year for both).

Each query ran 60 times (exports 15), with timings taken from the client.

| Query | 15,000 workspaces, p95 | 30,000 workspaces, p95 |
|---|---|---|
| Every workspace tile and chart in one pass (same filters as the table) | 72.7 ms | 29.4 ms |
| Tiles and charts filtered by division | 3.2 ms | 4.9 ms |
| Table page: overdue, by name, 50 rows (keyset) | 4.8 ms | 4.7 ms |
| Table page by storage | 1.6 ms | 1.6 ms |
| Search | 6.1 ms | 3.5 ms |
| Every guest tile and chart in one pass (pending, no data, not available and inactive kept apart) | 54.1 ms (20,000 guests) | 55.9 ms (50,000 guests) |
| Guest page: inactive, oldest sign-in first | 8.7 ms | 3.8 ms |
| Guest search | 11.3 ms | 17.5 ms |
| 12-month trend, 3 metrics | 24.6 ms | 19.1 ms |
| Complete export, all rows read from the database | 372 ms | 911 ms |

**All interactive queries are well under the p95 500 ms target at both 15,000 and 30,000
workspaces.** (The 15,000 tenant's dashboard p95 of 72.7 ms is a single outlier; its p50 is 17 ms.)

The complete export isn't a paged query. It streams to a file, at about 0.9 s for 30,000 rows from
the database, before writing the file.

**Caveats:**
- Laptop Docker figures, not Neon. They must be repeated against the UAT database after approval.
- API and network time are not included.

## 6. Refresh robustness (design for Phase 1)

**Guest sign-ins** (`GET /users?$filter=signInActivity/lastSuccessfulSignInDateTime ge W&$select=id,userType,signInActivity`, which addendum A showed works):

- **Watermark W.** Set to the *start* of the last fully successful sign-in step, minus a **48-hour overlap**, which covers Entra's up-to-24-hour delay. W only moves forward after every page has been stored.
- **Delayed updates.** A sign-in that Entra records late falls inside the overlap of the next run.
- **Stored values only increase:** `greatest(stored, new)`, so re-reading the overlap is harmless and repeatable.
- **Paging.** At most 500 users a page, following `@odata.nextLink`. After each page is committed, the next link is saved in the run's `cursor`.
- **Failures and retries.**
  - HTTP 429 and 5xx are retried, honouring `Retry-After`, with exponential back-off and a cap.
  - If a page still fails, the run ends as **partial**. W is not advanced, so the next run re-reads from the same W, and the saved next link lets a manual retry resume.
  - Nothing is lost; at worst some pages are read twice.
- **Permission or licence missing** (HTTP 403, or Entra's premium-licence error):
  - the sign-in step is recorded as `not_available` for the tenant, and the rest of the refresh continues;
  - stored sign-in values are kept but **shown as not available**, never as inactive;
  - nothing in the report depends on them.

**Guest identities:**
- `/users/delta`, filtered to guests in the database, with the delta link kept in the `cursor`.
- `@removed` marks `removed_at`.
- An expired delta token (HTTP 410) triggers one full identity pass.

**Workspaces:**
- Rebuilt from RENORYS records when their source fingerprint (`source_hash`) changes, plus the daily usage report.
- **Sites locked to NoAccess are not read.** Their site data and `site_data_refreshed_at` are kept and shown as *Locked — not refreshed, last successful refresh …*.

**Each run:**
- Takes the per-tenant running slot (database-enforced), records its stage and heartbeat, and writes the day's counts once it succeeds.
- A partial run does **not** overwrite the day's counts with incomplete figures.

**Off by default:** the scheduled refresh stays off until configuration and testing are complete, and is switched on per tenant in Settings.

## 7. Guest status: never confusing missing data with inactivity

Each guest is in exactly one of these states, worked out from `report_guests` at query time with the
configured threshold.

| State | Rule |
|---|---|
| **Pending invitation** | `invitation_state = PendingAcceptance`. Never inactive. |
| **Sign-in data not available** | The tenant's sign-in step is `not_available` (no permission or no licence). Never inactive. |
| **No sign-in recorded** | Invitation accepted, sign-in data available, but no successful sign-in on record (Entra holds it from 1 Dec 2023). Never inactive. |
| **Inactive** | Last successful sign-in older than the threshold (120 days by default). |
| **Active** | Last successful sign-in within the threshold. |

## 8. Same dataset, same filters

Every tile, chart, trend, table page and export of a tab is computed from the same table
(`report_workspaces` or `report_guests`) with the **same filter clause**. Trends use
`report_daily_counts` with the matching dimension. Selecting a division therefore changes every tile,
chart, trend and the table together. No chart has a separate source, and none calls Microsoft 365.

## 9. Decisions needed before the migration is applied to UAT

1. **Order of migrations.** UAT is at revision **0025**. 0028 follows **0026** (one index) and **0027** (the `permission_scan_scopes` table), which are committed but were each held for separate approval. Applying 0028 applies them too. 0027 makes the Unique Permissions scan start storing its detail rows.
   - **Recommended:** apply 0026 → 0027 → 0028 together on UAT **after the demonstrations**. All three are additive with a tested downgrade.
   - **Alternative:** a separate migration branch for 0028 alone. Possible, but it leaves two heads to manage, so it's not recommended.
2. **Timing:** after the customer demonstrations, so the demonstration release is untouched.
3. **Backup:** a `pg_dump` of `renorys_uat` only, taken immediately before upgrading (see §12; a Neon branch is not recommended because it includes Production).

## 10. Migrations 0026 and 0027 (added 24 December 2026)

Both are committed in `services/api/alembic/versions/` and have never been applied to UAT or Production.

| | 0026 `workspace_owner_lookup` | 0027 `permission_scan_scopes` |
|---|---|---|
| Adds | One index: `workspace_owners (lower(upn), workspace_id)`. | One table, `permission_scan_scopes`, with two indexes (path prefix and depth order). |
| Why | Guest Access and the other "workspaces I own" lists look up one person's workspaces. Without the index that reads every owner row. | Unique Permissions detail as searchable, pageable rows, so large workspaces can be browsed one level at a time on the server (Part 6, addendum C). |
| Why deferred | UAT deployments are image-only and never run migrations. Each migration was held for separate approval, and neither is needed for the code to work. | The same, plus decision N9 (raising the detail cap). Without the table, the app keeps the whole scan in one record, as before. |
| Effect on existing functionality | None. Same queries, only faster. `create index` briefly blocks writes to `workspace_owners`: milliseconds at UAT size. | Existing scans are unchanged until rescanned. From the next complete scan, detail rows are written and the scan record keeps a 500-item preview plus every item that grants a guest, so Guest Access still sees all guests. |
| Rollback | Drops the index. | Drops the table. Records keep their previews, and a rescan restores the full detail. |
| Images | Images built before and after run at either revision. | Images built before and after run at either revision: the app checks whether the table exists. |

## 11. Unique Permissions scan detail: storage, refresh, retention and growth

- **Stored:** one row per item with unique permissions (library, folder or file). Each row holds the library, path, depth, kind, change counts, principal kinds, search text and the item as JSON.
- **Refreshed:** scans run on demand, when an administrator starts one for a workspace. No timer runs them. A complete scan replaces that workspace's rows: delete and insert, in one transaction. A running or failed scan leaves the previous detail in place.
- **Retained:** only the latest complete scan per workspace. There is no history and no accumulation; this was measured: rescanning 40 workspaces left the row count unchanged.
- **Gap (pre-existing):** rows are not removed when a workspace is deleted. `permission_scans` already behaves the same way. Proposed as a later clean-up; not part of this migration.
- **Cap:** `PERMISSION_SCAN_MAX_DETAILED` is 500 by default, so a workspace stores at most 500 rows. Raising it (up to 50,000) is decision N9, and is not proposed now.

**Measured size:** 1.10–1.16 KB per row, including indexes. This was measured on the UAT copy with the application's own repository: 40 workspaces × 502 items, and 4 × 5,002. The scan record's 500-item preview adds about 12 KB per workspace (compressed), as today.

**Estimated growth.** This counts only workspaces that have been scanned; UAT today has 13 scans, with at most 2 unique items each.

| Average detailed items per scanned workspace | 15,000 workspaces | 30,000 workspaces |
|---|---|---|
| 5 | ~75k rows · ~85 MB | ~150k rows · ~170 MB |
| 20 | ~300k rows · ~340 MB | ~600k rows · ~680 MB |
| 100 | ~1.5M rows · ~1.7 GB | ~3M rows · ~3.4 GB |
| Worst case: every workspace at the 500 cap | ~7.5M rows · ~8.5 GB | ~15M rows · ~17 GB |

## 12. Backup and recovery without touching Production

UAT (`renorys_uat`) and Production (`neondb`) are separate databases on the same Neon project, compute and role.

- **Backup (recommended):** `pg_dump -Fc` of `renorys_uat` only. It is read-only and reads nothing else. One was taken on 23 December 2026: `C:\Users\renjp\RENORYS-UAT-backups\uat-20261223\renorys_uat-20261223-pre-0026-0028.dump` (Alembic `0025`). Take a fresh one immediately before applying.
- **Recovery:**
  1. First choice: `alembic downgrade 0025` against the UAT URL. This was validated (§13).
  2. Second choice: `pg_restore --clean --if-exists -d <UAT URL>` of the dump, which affects `renorys_uat` only. The restore was validated by restoring the dump into an isolated container.
- **Not recommended: a Neon branch or point-in-time restore.** Both work on the whole branch, which includes Production's `neondb`. Resetting or restoring the branch would roll Production back too, and a branch copies Production data. This replaces the earlier suggestion of a Neon branch or snapshot.
- **Shared dependencies:**
  - The migrations run on a connection to `renorys_uat` only, and their locks are per database.
  - `pg_trgm` is created per database, in `renorys_uat` only. If the privilege were missing, the 0028 transaction would roll back.
  - No roles, grants or server settings change.
  - The shared compute is used for seconds.
  - The UAT URL is taken from the UAT Container App's `database-url` secret and checked to contain `/renorys_uat` before use. No Production setting is read.

## 13. Validation against an isolated copy of the UAT database (24 December 2026)

The UAT dump was restored into a throwaway local `postgres:18` container: database `renorys_uat_copy`, Alembic `0025`, 37 tables, 3,267 rows, 13 MB. The steps ran with the real Alembic chain plus the draft 0028; the draft revision lives in a scratch folder and is not committed.

| Step | Result |
|---|---|
| `upgrade 0026`, `0027`, `0028`, one at a time | All succeeded. 2.6–3.8 s each, mostly Python start-up. |
| `upgrade head` rerun | No-op. |
| Existing data | Row counts and per-table checksums of all 36 existing tables identical before and after. |
| New objects | `workspace_owners_upn` and the two `permission_scan_scopes` indexes valid, 0 invalid indexes. The four `report_*` tables exist. The app's table check sees 0027. |
| `downgrade` to `0027`, `0026`, `0025` | All succeeded. Data identical, and the schema dump identical to the original `0025`. |
| `upgrade head` again | Succeeded (`0028`). |
| App Postgres tests on the copy | 27 of 28 passed: Unique Permissions indexed store, inventory, directory and inventory sort. The one failure was a route test that, pointed at the copy, read UAT's real role assignments and got 403. It passes against its usual test store; it is not migration-related. Test tenants were removed afterwards. |
| Storage growth probe | §11. The probe tenant was removed afterwards. |

Nothing was written to UAT. The UAT database is still at `0025`.

## 14. Approval (24 December 2026)

Migrations 0026, 0027 and 0028 are approved for CloudAventa UAT, to be applied after the customer demonstrations, on these conditions:
- a fresh UAT-only dump first;
- Production and shared Neon infrastructure unchanged;
- the tested rollback and recovery kept;
- the reporting refresh disabled by default;
- no `AuditLog.Read.All` without separate approval.

Production needs separate approval. The runbook is in `governance-reports-implementation-readiness.md`.

**Change to the draft 0028 since §13:** `report_workspaces` gains `unique_detailed` and `permission_scan_state` (`complete`, `capped`, `failed`, `running`, `not_scanned`; default `not_scanned`). The report can then tell a capped or failed scan, and a workspace never scanned, apart from a complete one. It is additive in the same table, and the migration is re-validated on its branch before UAT.

## Appendix: proposed SQL

Upgrade (abridged column comments). Applied verbatim in the throwaway test:

```sql
create table if not exists report_workspaces (
  tenant_id text not null references tenants(id), workspace_id text not null, name text not null, url text, site_id text,
  kind text, template text, division text, classification text, sensitivity_label text, external_sharing text,
  primary_owner text, secondary_owner text, owner_status text not null default 'unknown', owners_checked_at timestamptz,
  renewal_status text not null default 'not_set', renewal_due date, last_renewed_at timestamptz,
  lock_state text not null default 'none', lock_reasons text[] not null default '{}',
  owners_count int, members_count int, visitors_count int, guests_count int, unique_items int, scanned_at timestamptz,
  storage_bytes bigint, file_count int, last_activity_at timestamptz, usage_report_date date,
  open_violations int not null default 0, last_review_at timestamptz, last_certified_at timestamptz,
  created_at timestamptz, created_by text, registered_at timestamptz, lifecycle text,
  row_refreshed_at timestamptz not null, site_data_refreshed_at timestamptz, source_hash text, search text not null default '',
  primary key (tenant_id, workspace_id));
-- indexes: (tenant_id, lower(name), workspace_id); (tenant_id, renewal_status, renewal_due);
-- (tenant_id, owner_status) where owner_status <> 'valid'; (tenant_id, lock_state) where lock_state <> 'none';
-- (tenant_id, classification, division); (tenant_id, storage_bytes desc nulls last, workspace_id); gin (search gin_trgm_ops)

create table if not exists report_guests (
  tenant_id text not null references tenants(id), user_id text not null, display_name text, mail text, upn text, domain text,
  company text, created_at timestamptz, account_enabled boolean, invitation_state text, invitation_changed_at timestamptz,
  source text not null, guest_record_id text, primary_sponsor text, secondary_sponsor text,
  sponsor_status text not null default 'na', entra_sponsors text[] not null default '{}',
  renewal_status text not null default 'na', renewal_due date,
  last_success_sign_in timestamptz, sign_in_data text not null default 'not_available', sign_in_checked_at timestamptz,
  known_workspaces int not null default 0, removed_at timestamptz, row_refreshed_at timestamptz not null,
  search text not null default '', primary key (tenant_id, user_id));
-- indexes (all "where removed_at is null" except sponsor and search): (tenant_id, lower(display_name), user_id);
-- (tenant_id, source); (tenant_id, last_success_sign_in); (tenant_id, invitation_state);
-- (tenant_id, sponsor_status) where sponsor_status in ('one_invalid','none'); gin (search gin_trgm_ops)

create table if not exists report_daily_counts (
  tenant_id text not null references tenants(id), report text not null, day date not null, metric text not null,
  dimension text not null default '', value numeric not null, primary key (tenant_id, report, day, metric, dimension));

create table if not exists report_refresh_runs (
  id text primary key, tenant_id text not null references tenants(id), trigger text not null, requested_by text,
  status text not null, stage text, started_at timestamptz not null default now(), heartbeat_at timestamptz not null default now(),
  finished_at timestamptz, rows_changed int not null default 0, cursor jsonb not null default '{}'::jsonb, error text);
create unique index if not exists report_refresh_one_running on report_refresh_runs (tenant_id) where status = 'running';
create index if not exists report_refresh_recent on report_refresh_runs (tenant_id, started_at desc);
```

Downgrade:

```sql
drop table if exists report_refresh_runs;
drop table if exists report_daily_counts;
drop table if exists report_guests;
drop table if exists report_workspaces;
```
