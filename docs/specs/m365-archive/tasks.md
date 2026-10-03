# Microsoft 365 Archive for workspaces — Tasks

Status: **Approved; in implementation** · 2026-10-03 · From `requirements.md` and `design.md`

Each task is written test-first: the tests named under it are written and seen
failing before the code. "Done" means its tests pass, the full API suite passes
from the repo root (so `services/api/.env` isn't loaded), `tsc` is clean for
frontend tasks, and `docs/development-log.md` has the entry.

Order: T1–T8 need nothing from the tenant and can start now. T0 and T10 need
Microsoft 365 Archive enabled in cloudaventa (D4).

| # | Task | Traces | Depends on | Status |
|---|---|---|---|---|
| T0 | Tenant spike | R1, R3, R4, R8.3, risks | Archive enabled (D4) | ✅ done (findings in design §1) |
| T1 | Domain rules | R2, R4, R5 | — | ✅ done |
| T2 | Data: migration 0013 + repositories | R4, R5.3, R7 | T1 | ✅ done |
| T3 | Provider: protocol, mock, Graph adapter | R1, R3, R4, R8.2–3, N2 | T1 (T0 for the fallback and "not enabled" mapping) | ✅ done (fallback stubbed until T0) |
| T4 | Service: eligibility, archive, reactivate, snooze | R1–R3, R5.3, R7, N1, N3 | T1–T3 | ✅ done |
| T5 | API routes, settings, health | R1–R3, R8.1, R8.4, N2 | T4 | ✅ done |
| T6 | Reconciler timer | R4 | T4 | ✅ done |
| T7 | Guards on the rest of Polaris | R6 | T4 | ✅ done |
| T8 | Inactivity candidates | R5 | T4 | ✅ done |
| T9 | UI, both themes | R1.2, R2.1, R3.2, R4.5, R5.2, R7.2, R8.1 | T5, T8 | ✅ done |
| T10 | Tenant end to end + release | all | T0, T5–T9 | 🟡 e2e PASS against the tenant; release (deploy + flag) pending |

## T0 — Tenant spike (blocked on enablement)

On a lab workspace ("Polaris Archive Lab …"), app-only with the existing certificate:
1. Before enablement: call `POST /beta/sites/{id}/archive` once and record the exact refusal → defines the "not enabled" mapping (design §9).
2. After enablement: archive; poll `GET /v1.0/sites/{id}?$select=siteCollection` every 30 s and record when `archivalDetails` appears and its values.
3. Reactivate within 7 days via `POST /beta/sites/{id}/unarchive`; record 202/Location/polling, or the 423.
4. If 423: try, in order, the SharePoint tenant admin API (the `SPO.Tenant/sites` route used for labels) and `Set-SPOSiteArchiveState` with certificate auth in pwsh; record what works app-only.
5. Check `facts` reads: hub flag, template, Teams channel membership types.
6. Archive the lab workspace again immediately after reactivating → record the 4-month cooldown error.

**Done:** findings written into design §1 (replacing "Unverified until the spike"), the fallback chosen, error payloads captured as test fixtures for T3.

## T1 — Domain rules (`app/domain/archive.py`)

Tests first, `tests/test_archive_domain.py`:
- each blocker code alone, and several together (all reported, R2.1);
- `unknown` when facts couldn't be read (R2.3);
- cooldown boundary (exactly 4 months);
- `is_candidate`: threshold, never-read, snoozed, not eligible, not Active (R5.1);
- `next_state` for every arrow in the state machine, the 7-day rollover, and outside-Polaris changes (R4.3–4).

**Done:** pure module, no I/O; `WorkspaceStatus.ARCHIVED` added.

## T2 — Data

- `alembic/versions/0013_workspace_archive.py` (design §4), idempotent; verify on a disposable Postgres: fresh database, and upgrade from 0012.
- Domain `Workspace` gains the archive record; repositories read/write it with explicit columns; `list_in_flight()`; memory store mirrors both.
- Tests: repository round trip in memory; serialisation round trip.

**Done:** `alembic heads` single head `0013`; both upgrade paths verified.

## T3 — Provider

- `ArchiveProvider` protocol, `MockSiteArchive`, `GraphSiteArchive` (design §5), wired in `deps.py` from `M365_ARCHIVE_ENABLED` + Graph configuration.
- Tests (`tests/test_archive_graph.py`, `httpx.MockTransport`): request paths and verbs; 204/202 handling; already-archived as success; 423 → fallback (stubbed until T0); status parsing incl. absent `archivalDetails`; every failure → `ArchiveUnavailable`/`ArchiveRefused`, never another exception type.

**Done:** no Microsoft 365 call possible from tests (R8.2).

## T4 — Service (`app/services/archive_service.py`)

Tests first, `tests/test_archive_service.py`, mock provider:
- owner archives an eligible workspace → Archiving, audited with reason (R1.1, R1.3–4);
- non-owner refused, nothing changed (R1.5);
- provider failure → previous state kept, audited, error raised (R1.6);
- second archive → no second provider call (R1.7);
- blockers → refused with every reason (R2);
- reactivate from Recently archived and from Archived; cooldown recorded (R3);
- snooze by owner; refused for non-owner (R5.3).

## T5 — API

- `app/api/routes/archive.py` (design §7), schemas, settings (`M365_ARCHIVE_ENABLED`, `ARCHIVE_SUGGEST_AFTER_DAYS`, `ARCHIVE_SNOOZE_DAYS`), `/health.m365ArchiveConfigured`, `archiveState`/`archiveCandidate` on workspace payloads.
- Route tests: every status code in design §7/§9, messages in plain words, no 500 on provider failure, feature off → 409 "not enabled for this tenant".

## T6 — Reconciler

- `reconcile_archive` timer (10 min) in `function_app.py` → `archive_service.reconcile`.
- Tests: in-flight transitions, 7-day rollover, outside-Polaris archive and reactivation adopted and audited as "Microsoft 365", one failing workspace doesn't stop the run.

## T7 — Guards (R6)

- `require_active` in access grant/revoke, template apply, migration creation, certification scheduling; certification due and drift checks skip archived workspaces.
- Tests per guard: refused with "the workspace is archived"; reading still works (R6.4).

## T8 — Inactivity candidates (R5)

- Candidate flag computed in the workspace list/detail and in "pending actions"; snooze endpoint.
- Tests: candidate appears after threshold; disappears when snoozed, archived, or active again; never auto-archived.

## T9 — UI (both themes)

- `lib/api/types.ts`/`client.ts`: archive state, eligibility, archive/reactivate/snooze calls.
- Manage Workspace: live Archive action, confirm dialog with consequences + blockers + reason; archived banner; Reactivate; access editing disabled while archived.
- My Workspaces / Home: badges, "Archive candidates" filter, row menu items.
- Needs your attention: candidate items with Review / Keep active.
- Archive & Restore: Microsoft 365 *site* form live; "Archived items" tab live; file-level form stays a preview.
- Feature off → "Not enabled for this tenant".
- Verify: `tsc`; Playwright walkthrough against the local mock API in Modern and Classic, including 1280 px (lesson of 2026-10-03).

## T10 — End to end and release

- `services/api/scripts/e2e_site_archive.py`: lab workspace via the API → archive → Graph shows `recentlyArchived` → reactivate → Active; prints timings; `--cleanup`.
- Deploy: migration 0013 runs in the workflow; set `M365_ARCHIVE_ENABLED=true` on the Function App only after the e2e passes.
- README: operator steps (enable Archive in the tenant, the setting, what owners see).
