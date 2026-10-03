# Microsoft 365 Archive for files — Requirements

Status: **Approved; in implementation** · 2026-10-03 · Follows `docs/specs/m365-archive` (sites)

Scope: archiving files in a workspace's SharePoint libraries to Microsoft 365
Archive, and reactivating them. Archived files stay in place — listed, searchable,
retained — but can't be opened until reactivated. Blob archive stays out of scope.

## 1. Decisions (product owner, 2026-10-03)

| ID | Decision |
|---|---|
| FD1 | **Owners archive** (primary/secondary), directly, audited — as for sites (D1). |
| FD2 | **Both ways of choosing**: a rule ("files in this library/folder not modified for N days", previewed first) and a picker (tick files/folders). |
| FD3 | **Owners and members reactivate** files through Polaris, audited (SharePoint already lets anyone with read access). |
| FD4 | **SharePoint's own Archive action stays on.** Polaris shows files archived there too and doesn't change tenant or site settings. |

## 2. Requirements

### FR1 — Choose by rule (inactive files)
1. An owner picks a workspace, a library, optionally a folder, and a threshold (180 / 365 / 730 days or a number).
2. Before anything is archived the system shall preview: how many files match, their total size, how many are skipped and why (already archived, can't be archived), and a sample of the matching files.
3. When the owner confirms, the system shall create one **archive job** for exactly the files the preview matched (re-evaluated at confirmation).

### FR2 — Choose files and folders
1. An owner browses a library folder by folder; every file shows whether it's archived.
2. Ticking a folder means every file under it (recursively). The system shall show how many files the selection resolves to before confirming.
3. Confirming creates an archive job for those files.

### FR3 — Archive jobs
1. A job archives its files one by one, records each file's outcome (archived, skipped with reason, failed with reason), and keeps totals (files, bytes).
2. A job survives a restart: unfinished files are picked up again and none is archived twice.
3. The job's owner and the workspace's owners can see its progress and the per-file outcomes; it ends **Completed**, **Completed with problems** or **Failed**.
4. Microsoft 365 refusing because Archive isn't turned on fails the job with that reason; throttling slows it down rather than failing files.
5. An audit event is written when a job is created and when it finishes (with totals).

### FR4 — Reactivate files
1. Owners and members can reactivate an archived file through Polaris (FD3); the system shall say whether it's back immediately or reactivating (up to 24 hours).
2. The workspace shows its archived files (from Microsoft 365, including ones archived in SharePoint — FD4) with Reactivate.
3. Each reactivation is audited.

### FR5 — Safety and rules
1. Only owners create jobs; non-owners get "not permitted".
2. No job on a workspace whose site is archived (the site must be reactivated first) or while archiving is off (`M365_ARCHIVE_ENABLED`).
3. Files Microsoft 365 can't archive are skipped, not failed: OneNote files, SharePoint pages (`.aspx`), files already archived, and anything in the Site Assets library.
4. Before confirming, the owner is told: archived files can't be opened (some apps — Word/PowerPoint for the web, mobile apps, Mac sync — may show errors); search, retention and eDiscovery still apply; reactivation is instant for about a week and up to 24 hours after; storage is billed only beyond quota.
5. Microsoft documents a 120-day re-archive restriction after a file is reactivated; Graph didn't enforce it in the tenant (2026-10-03). Polaris records reactivations it performs and skips those files for 120 days.

### FR6 — Operability
1. Every Microsoft 365 failure maps to a 4xx/503 with a reason; nothing answers an unexplained 500.
2. Beta APIs only behind the provider; a mock for local use and tests; the test suite never calls Microsoft 365.

## 3. Out of scope
Automatic archiving (Purview retention "archive" actions are configured in Purview, not here); switching off SharePoint's own Archive action (FD4); Blob archive; OneDrive.
