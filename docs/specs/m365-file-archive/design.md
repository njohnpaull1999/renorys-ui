# Microsoft 365 Archive for files — Design

Status: **Approved; in implementation** · 2026-10-03 · Implements `requirements.md`

## 1. Platform facts — measured in the tenant (lab site `polarisarchivelab-1650`, 2026-10-03)

| Call | Result |
|---|---|
| `POST /beta/drives/{d}/items/{file}/archive` (app-only) | **204**, immediate |
| `GET /v1.0/drives/{d}/items/{file}/content` while archived | **423** `locked` / inner `contentArchived`: "This file is currently inaccessible because it is archived…" |
| `POST /beta/drives/{d}/items/{file}/unarchive` | **200** in 0.2 s, returns the driveItem (instant for a fresh archive). Docs: a slower reactivation returns `"archiveStatus": "reactivating"`. |
| Re-archive straight after reactivating | **204** — the documented 120-day restriction isn't enforced by Graph |
| `POST …/{folder}/archive` without `Prefer: respond-async` | 400 `notSupported` "Synchronous operations are supported only for files." |
| `POST …/{folder}/archive` with `Prefer: respond-async`, files uploaded seconds earlier | 405 "Cannot archive an empty folder. If you added files recently, please try again in a few minutes." |
| Where the state is | **beta** driveItem `file.archiveStatus` (`fullyArchived`, …) — only without `$select`; absent in v1.0. **v1.0** list items: `$expand=fields($select=FileLeafRef,_FileArchiveStatus)` → `''` for active, `fullyArchived` etc. |
| A file re-archived after reactivation | reported `fullyArchived` at once (not `recentlyArchived`) |

Permissions: application `Files.ReadWrite.All` or `Sites.FullControl.All` (held).
Sources: [driveItem: archive (beta)](https://learn.microsoft.com/en-us/graph/api/driveitem-archive?view=graph-rest-beta), [Developer guidance](https://learn.microsoft.com/en-us/microsoft-365/archive/developer-guidance), [Overview — File Archive limitations](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-overview).

**Choice:** Polaris archives **file by file** (sync, 204) for both rules and folder
selections, expanding folders itself. Folder-level async archive is avoided: it
fails on recently changed folders, reports only a monitor URL, and wouldn't give
per-file outcomes (FR3.1).

## 2. Shape

```
UI  Archive & Restore → Microsoft 365 Archive: files (rule | picker) · jobs · archived files
API routes/file_archive.py ─► services/file_archive_service.py ─► domain/file_archive.py (pure)
                                   │                                   (plan, skip rules, job totals)
                                   ├─► repositories: file_archive_jobs, file_archive_items (0014)
                                   ├─► audit
                                   └─► providers/file_archive.py: FileArchiveProvider
                                           ├─ GraphFileArchive (beta archive/unarchive, beta children, v1.0 list items)
                                           └─ MockFileArchive
Timer run_file_archive_jobs (every 2 min) ─► service.process_pending()
```

## 3. Domain (`app/domain/file_archive.py`)

- `FileFacts(item_id, name, path, size, modified, is_folder, archive_status)`.
- `skip_reason(f, library)` → `None` or one of: `already_archived`, `unsupported_type` (`.one`, `.onetoc2`, `.aspx`), `site_assets`, `recently_reactivated` (Polaris's 120-day record).
- `plan_rule(files, older_than_days, now)` and `plan_selection(files)` → `Plan(to_archive, skipped[(file, reason)], bytes)`.
- `FileArchiveJob(id, workspace_id, kind, drive_id, library, folder, older_than_days, status, totals, requested_by, reason, created_at, started_at, finished_at, error)`; statuses `Queued`, `Running`, `Completed`, `Completed with problems`, `Failed`.
- `FileArchiveItem(job_id, item_id, name, path, size, status: Pending|Archived|Skipped|Failed, detail)`.
- `finish(job, items)` → final status and totals.

## 4. Data (migration `0014_file_archive.py`, idempotent)

`file_archive_jobs` (id, tenant_id, workspace_id → workspaces, kind, drive_id, library, folder,
older_than_days, status, totals jsonb, requested_by, reason, error, created/started/finished)
and `file_archive_items` (job_id → jobs on delete cascade, item_id, name, path, size, status,
detail; primary key (job_id, item_id)), plus `file_reactivations` (tenant_id, drive_id, item_id,
reactivated_at, by) for FR5.5.

## 5. Provider (`app/providers/file_archive.py`)

```python
class FileArchiveProvider(Protocol):
    async def libraries(ws) -> list[Library]                    # GET /v1.0/sites/{id}/drives
    async def children(ws, drive_id, folder_path) -> list[FileFacts]   # beta children (archive status)
    async def walk(ws, drive_id, folder_path) -> AsyncIterator[FileFacts]  # recursive, paged
    async def archive(ws, drive_id, item_id) -> None            # beta, 204
    async def reactivate(ws, drive_id, item_id) -> str          # "active" | "reactivating"
```
Errors: `FileArchiveRefused` (409: not enabled `featureNotEnabled`, unsupported, …),
`FileArchiveUnavailable` (503), `FileArchiveThrottled` (429 with Retry-After). Reuses the
site provider's token/Graph plumbing and its site-id resolution.

## 6. Service (`app/services/file_archive_service.py`)

- `libraries`, `browse` (owners and members can look; owners act).
- `preview(rule)` → plan summary + up to 50 sample files.
- `create_job(kind, …)` — owner; workspace Active and archiving on; re-plans at confirmation;
  stores job + items; audits; starts processing in the background.
- `process(job_id, budget=200)` — archives pending items, one at a time; 429 → stop the run
  and leave the rest pending (the timer resumes); a not-enabled refusal fails the job; per-file
  refusals become Skipped/Failed with Microsoft's message; finishing audits totals.
- `process_pending()` — timer entry: every Queued/Running job, one budget each.
- `archived_files(ws)` — v1.0 list items with `_FileArchiveStatus` (files only, non-empty).
- `reactivate_file(ws, drive_id, item_id)` — owners and members; records the reactivation (FR5.5); audits.

## 7. API

| Method & path | Who | Notes |
|---|---|---|
| `GET /workspaces/{id}/libraries` | anyone with a role | document libraries |
| `GET /workspaces/{id}/libraries/{driveId}/children?path=` | anyone with a role | picker; archive status per file |
| `POST /workspaces/{id}/file-archive/preview` | owners | `{driveId, folder, olderThanDays}` |
| `POST /workspaces/{id}/file-archive/jobs` | owners | `{kind: inactive\|selection, driveId, folder?, olderThanDays?, itemIds?, reason?}` → 202 job |
| `GET /workspaces/{id}/file-archive/jobs`, `GET /file-archive/jobs/{jobId}` | anyone with a role | progress, per-file outcomes |
| `GET /workspaces/{id}/archived-files` | anyone with a role | from Microsoft 365 |
| `POST /workspaces/{id}/libraries/{driveId}/items/{itemId}/reactivate` | owners, members | |

## 8. UI (both themes)
Archive & Restore's **Archive files** form becomes live: workspace → library → mode
(**Inactive files**: folder + days → Preview → Archive N files; **Choose files**: folder
browser with checkboxes → Archive selected), the consequences (FR5.4), and the job's
progress with per-file outcomes. **Archived items** gains a Files section: pick a
workspace, see its archived files, Reactivate.
