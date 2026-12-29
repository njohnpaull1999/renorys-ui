# Governance Reports: acceptance tests

Workspace Governance and Guest User Governance (specification Part 7, addenda A and B; approved mock-ups in
`governance-reports-mockups/`). Branch `feature/governance-reports`. CloudAventa UAT only; Production is untouched.

**How to read the status columns**

- **Automated (local)** means a passing automated test on a developer machine, in memory or on a throw-away
  local Postgres. It is *not* acceptance.
- **UAT (signed in)** is the acceptance result: checked by a person signed in to CloudAventa UAT, in both themes
  where the row says so. It stays *Pending* until migrations 0026–0028 are applied to UAT. That happens only
  after the customer demonstrations and the product owner's confirmation (runbook in
  `governance-reports-implementation-readiness.md`).

| Status | Meaning |
|---|---|
| ✅ | Passed |
| ⏳ | Not yet run |
| — | Not applicable |

## A. Access and isolation

| # | Test | Automated (local) | UAT (signed in) |
|---|---|---|---|
| A1 | Only Service Administrators see Administration › Reports; anyone else gets 403 from every report endpoint, including exports and refresh; refusals are audited | ✅ `test_reports_api` `test_only_service_administrators`; menu hidden (`governance-reports.spec.ts`) | ⏳ |
| A2 | A tenant's reports, runs, counts and exports show only its own data | ✅ `test_reports_pg` (two tenants, one database) | ⏳ |
| A3 | A refresh running in one tenant never blocks another tenant's refresh | ✅ `test_reports_pg`, `test_reports_refresh` | ⏳ |
| A4 | Reports say "not ready" (no error) while migration 0028 is not applied, and nothing else in RENORYS changes | ✅ `test_not_ready_without_migration_0028`; refresh skips | ⏳ |

## B. Refresh

| # | Test | Automated (local) | UAT (signed in) |
|---|---|---|---|
| B1 | The overnight refresh is **off** by default; nothing runs until a Service Administrator turns it on | ✅ `test_schedule_does_nothing_while_switched_off`, settings default | ⏳ |
| B2 | Once on, it runs once at the set local time (UK by default), not again for the same slot, and not if more than six hours late | ✅ `test_overnight_refresh_is_off_by_default_and_runs_once_in_its_window` | ⏳ |
| B3 | One refresh at a time per tenant, across API instances (database index) | ✅ `test_reports_pg`, `test_one_refresh_at_a_time` | ⏳ |
| B4 | A refresh that stops responding for 30 minutes is marked failed and no longer blocks | ✅ `test_a_run_that_stopped_responding_is_marked_failed` | ⏳ |
| B5 | Manual refresh is limited per tenant (default once an hour, shared by all administrators) | ✅ `test_manual_refresh_is_limited_per_organisation` | ⏳ |
| B6 | An interrupted guest read resumes from the saved page; the next refresh reads changes only | ✅ `test_interrupted_guest_read_resumes_where_it_stopped` | ⏳ |
| B7 | An expired change link (HTTP 410) leads to a full read, which removes guests deleted in the meantime | ✅ `test_expired_change_link_starts_a_full_pass_that_removes_deleted_guests` | ⏳ |
| B8 | A failure in one stage is recorded (run *partial*) without losing the others | ✅ `test_failure_in_one_stage_does_not_lose_the_others` | ⏳ |
| B9 | Unchanged rows are not rewritten (a second refresh changes 0 rows) | ✅ `test_a_second_refresh_changes_nothing_when_nothing_changed`, `test_reports_pg` | ⏳ |
| B10 | Every refresh is audited (who or "system", trigger, result) | ✅ `test_a_refresh_is_audited_and_records_daily_counts` | ⏳ |
| B11 | Daily counts are kept per filter combination for 12 months (400 days) | ✅ same test; `test_reports_pg` | ⏳ |

## C. Workspace Governance data

| # | Test | Automated (local) | UAT (signed in) |
|---|---|---|---|
| C1 | Every governed RENORYS workspace appears once; deleted and awaiting-approval ones do not | ✅ `test_every_governed_workspace_is_reported_once` | ⏳ |
| C2 | Renewal, ownership and lock match Workspace Renewal & Ownership for the same workspace | ⏳ Phase 5 cross-check | ⏳ |
| C3 | Unique Permissions shows Complete, Capped, Failed, Scanning and Not scanned separately; nothing unscanned reads as "no unique permissions" | ✅ `test_scan_states_never_read_as_clean_when_not_complete` | ⏳ both themes |
| C4 | A workspace locked to *No access* keeps its last site figures, with the time they were read | ✅ `test_no_access_lock_keeps_last_site_figures` | ⏳ |
| C5 | Read-only, No access and Lock pending are shown separately | ✅ `test_lock_states` | ⏳ |
| C6 | Tiles, charts, trends, table and filtered export agree under the same filters | ✅ store parity; `test_dashboard_rows_and_drill_down_agree`, `test_csv_export_filtered_and_complete_is_audited` | ⏳ |

## D. Guest User Governance data

| # | Test | Automated (local) | UAT (signed in) |
|---|---|---|---|
| D1 | RENORYS-managed and Entra-only guests are told apart; Entra-only guests are reported only | ✅ `test_entra_only_and_governed_guests_are_told_apart` | ⏳ |
| D2 | Pending invitation, Not available, No sign-in recorded, Inactive and Active are separate states; only a recorded sign-in older than the threshold is Inactive | ✅ `StateTests` | ⏳ both themes |
| D3 | Without AuditLog.Read.All (not requested), sign-in data reads *Not available* for everyone and no guest is counted inactive | ✅ `test_without_the_permission_sign_in_data_is_not_available` | ⏳ (expected on UAT: consent deferred) |
| D4 | Sign-ins only move forward; late sign-ins (up to 48 h) are still picked up; the watermark advances only after a full read | ✅ `test_sign_ins_only_move_forward_and_the_watermark_overlaps`, `test_failed_guest_read_skips_sign_ins_and_keeps_the_watermark` | — (needs the permission) |
| D5 | Thresholds of 90, 120 (default) and 180 days | ✅ `StateTests`, `test_reports_pg` | ⏳ |
| D7 | A disabled account is shown as Disabled whatever its sign-in activity; the creation date is never shown as the last sign-in | ✅ `test_states_threshold_and_export_safety` | ⏳ |
| D6 | Guests deleted in Entra leave the report | ✅ `test_deleted_guests_reported_by_the_change_read_are_removed` | ⏳ |

## E. Interface (Phases 3–4)

| # | Test | Automated (local) | UAT (signed in) |
|---|---|---|---|
| E1 | Donut, bar and 12-month trend charts; clicking a segment opens the matching drill-down list | ✅ Workspace and Guest: `governance-reports.spec.ts` (both themes, 8 passed) | ⏳ both themes |
| E2 | Shared filters above the tiles apply to every tile, chart, trend, table and filtered export | ✅ Workspace and Guest (API tests and screen; the guest threshold is sent with every request) | ⏳ |
| E3 | Details panel for a workspace and for a guest | ✅ Workspace and Guest (both themes); the guest panel never shows the creation date as a sign-in | ⏳ both themes |
| E4 | Configurable columns, remembered per browser | ✅ Workspace; Guest (same component, own key) | ⏳ |
| E5 | CSV and Excel export, filtered or complete; the complete Excel export includes summary and trend sheets; exports are audited; cells never run as formulas | ✅ API (`test_complete_excel_export_has_summary_and_trend_sheets`, `test_states_threshold_and_export_safety`); ✅ screen: filtered CSV for both reports | ⏳ |
| E6 | Schedule settings and manual refresh, with last-refresh time and run history | ✅ schedule off by default, manual refresh | ⏳ |
| E7 | Data freshness is shown on every dashboard | ✅ Workspace and Guest | ⏳ |

## F. Performance

| # | Test | Automated (local) | UAT (signed in) |
|---|---|---|---|
| F1 | Dashboard and table pages p95 < 500 ms at 15,000 workspaces and 15,000 guests | ✅ Workspaces at 15k (local Postgres 16, 24 Dec): dashboard p95 229 ms, table pages 66–154 ms, details 54 ms. ✅ Guests at 15k: dashboard p95 232 ms, table pages 64–105 ms, details 52 ms | ⚠ UAT (Neon), Workspace report, 24 Dec: dashboard median 368 ms, slowest 795 ms (first call on a new connection); table pages median 125 ms. Steady state under 400 ms; one-statement dashboard proposed |
| F2 | Assessed at 30,000 | ✅ Workspaces at 30k: dashboard p95 316 ms, table pages 66–191 ms, complete export 1.5 s. ✅ Guests at 30k: dashboard p95 251 ms, table pages 70–128 ms, details 53 ms, complete export 4.2 s | — |
| F3 | CSV exports stream in batches of 2,000 rows; Excel is built from the same batches (about 30 MB at 30k rows) | ✅ API; complete-export read at 30k: workspaces 1.5 s, guests 4.2 s | ⏳ |

## G. Safeguards

| # | Test | Result |
|---|---|---|
| G1 | No Production change | Holds: nothing deployed; branch local only |
| G2 | AuditLog.Read.All not requested or granted | Holds |
| G3 | Demonstration release (`feature/renspace-v1`) unchanged | Holds: all work on `feature/governance-reports` |
| G4 | 0026–0028 applied to UAT only after the demonstrations and confirmation, with a fresh UAT-only dump first | Pending (not applied) |
