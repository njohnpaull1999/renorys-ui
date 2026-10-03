# Restoring archived sites — Requirements

Status: **Approved; in implementation** · 2026-10-03 · Follows `docs/specs/m365-archive` (sites)

Scope: bringing a workspace's site back from Microsoft 365 Archive as a tracked
**restore**: every reactivation is recorded, followed until Microsoft 365 reports
the site active, listed under Archive & Restore → **Restore jobs**, and announced
to the people concerned in Polaris and by email. Reactivation itself (Graph
`/unarchive`) already exists (`docs/specs/m365-archive`, R3); this adds the
tracking and the notifications around it.

## 1. Decisions (product owner, 2026-10-03)

| ID | Decision |
|---|---|
| RD1 | **Owners only** restore, directly, as today (D3). No requests or approvals; no admin override. |
| RD2 | **Restore jobs tab**: every site restore with who, when, state (Reactivating → Restored) and how long it's expected to take. |
| RD3 | **In-app and email** notification when a site is back. Email needs an application mail permission in the tenant (design §5). |

## 2. Requirements

### SR1 — A restore is recorded
1. When an owner reactivates a workspace through Polaris, the system shall record a **restore**: workspace, who, when, the state it was restored from, and the expected time (immediate if it was archived less than 7 days ago, otherwise up to 24 hours).
2. When Microsoft 365 reports a site reactivated that Polaris didn't reactivate (SharePoint admin center), the system shall record a restore attributed to "outside Polaris".
3. A workspace has at most one restore in progress.

### SR2 — A restore completes
1. When Microsoft 365 reports the site active, the restore shall become **Restored** with the time it completed and how long it took. The workspace is usable again (existing R6 guards lift).
2. The site's state is read straight after reactivation and then by the reconciler (every 10 minutes) — a restore completes within about 10 minutes of Microsoft 365 finishing it.
3. A restore still reactivating 25 hours after it started shall be flagged **Taking longer than expected**, audited once, and notified once (SR4); it keeps being checked.
4. If Microsoft 365 reports the site archived again, the restore shall end **Failed** with that reason.

### SR3 — Restore jobs
1. Archive & Restore → **Restore jobs** (both themes) lists restores for workspaces the viewer has a role in: workspace, started by, started, from state, expected, state, completed / duration. Newest first; in-progress first.
2. Available whenever Microsoft 365 Archive is on (`/health.m365ArchiveConfigured`), like Archived items.
3. Reactivate stays where it is (Manage Workspace, Archived items) — the tab tracks; it doesn't start restores.

### SR4 — Notifications
1. When a restore becomes Restored, Taking longer than expected, or Failed, the system shall notify the person who started it and the workspace's owners (once each; "outside Polaris" restores notify the owners).
2. **In app:** the bell (both themes) shows the signed-in user's notifications, unread count, and links to the workspace; they can be marked read (one or all).
3. **Email:** the same recipients get an email from a configured sender mailbox, when email is configured. Email failing never blocks the in-app notification or the restore; failed sends are retried a few times and the outcome is kept.
4. Each notification is sent once, however often the reconciler runs (idempotent).

### SR5 — Operability
1. Every failure maps to a 4xx/503 with a reason; nothing answers an unexplained 500.
2. Email is off unless its setting is present; the test suite never calls Microsoft 365 or sends mail.
3. Restores and notifications are kept in the database (memory store for local).

## 3. Out of scope
Restore requests from members and approvals (RD1); admin restores of orphaned sites; restoring deleted sites (recycle bin); restoring archived *files* in this tab (they reactivate from Archived items); Blob restore; Teams/Outlook notifications; notification preferences.
