# Database housekeeping backlog

Clean-up of data that no longer has a purpose. Each item needs separate approval before anything is
deleted. Always on UAT first, with a fresh UAT-only `pg_dump` taken before the change. Never in
Production without its own approval.

| Id | Item | Found | Status |
|---|---|---|---|
| HK-1 | Orphaned Unique Permissions scan records | 24 Dec 2026 | Recorded; not started |

## HK-1 · Orphaned Unique Permissions scan records

**What:** when a workspace is deleted or leaves RENORYS, its scan record stays. This covers the
record in `permission_scans` and, once migration 0027 is applied, its detail rows in
`permission_scan_scopes`. Nothing reads them, but they take space: up to about 500 rows of about
1.1 KB per workspace at the default cap.

**Why it matters:**
- storage growth (see `docs/reports/governance-reports-migration-safety.md` §11);
- governance reports must not count scans of workspaces that no longer exist. The report refresh
  reads only workspaces RENORYS still holds, so the reports are correct either way.

**Proposed controlled clean-up (for approval):**

1. **Report first.** Count, per tenant, the scan records whose workspace has no row in
   `workspaces` (or is marked deleted). Use counts only, and record them in the development log.
2. **Grace period:** keep orphaned records for 30 days after the workspace is deleted, so a
   restored workspace keeps its last scan.
3. **Delete in batches** per tenant, both tables in one transaction per workspace. Audit each run
   with its counts.
4. **Going forward:** remove a workspace's scan record and detail rows when the workspace is
   permanently deleted, in the same operation.
5. **Rollback:** restore from the pre-change dump. The data is derived, so a rescan also restores
   it.

**Not in scope:** changes to how scans run, or to the 500-item detail cap (decision N9).
