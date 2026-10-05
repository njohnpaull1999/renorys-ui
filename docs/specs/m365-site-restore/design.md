# Restoring archived sites — Design

Status: **Approved; in implementation** · 2026-10-03 · Implements `requirements.md`

## 1. What exists

- `archive_service.reactivate` (owners) calls Graph `/unarchive`, sets the
  workspace **Reactivating**, audits, then reads the state once (`_observe`).
- The `reconcile_archive` timer (every 10 minutes) reads Microsoft 365's state for
  every workspace not Active and a sample of Active ones; `_apply` moves the
  record (`next_state`) and audits each transition, adopting changes made outside
  Polaris (SharePoint admin center).
- Measured 2026-10-03: a recently archived site reactivated in about 1 s; Microsoft
  documents up to 24 hours once a site is past its first 7 days.
- No notifications, no email, no Restore jobs view (a disabled tab in Modern,
  nothing in Classic).

## 2. Shape

```
reactivate() ──► SiteRestore (Reactivating) ──► _observe/_apply ──► _track_restore
reconcile_archive timer ──► _apply ──► _track_restore ─┬─ Active → Restored  ─┐
                         └► flag_overdue (25 h)        ├─ archived → Failed  ─┼─► notification_service.notify
                         └► notification_service.send_pending (email retries) └─ outside reactivation → new restore
notify ─► notifications (in app, one per recipient+event) ─► Mailer (Graph sendMail) when configured
UI: Restore jobs tab (both themes) · bell (both themes) · existing Reactivate buttons
```

## 3. Domain

`app/domain/site_restore.py` (pure):
- `RestoreState`: `Reactivating`, `Restored`, `Failed`.
- `SiteRestore`: id, workspace_id, workspace_name, `started_by` (None = outside
  Polaris), started_at, `from_state` (Recently archived / Archived), state,
  completed_at, `overdue_at` (set once when flagged), error. Properties:
  `expected` ("Immediate" | "Up to 24 hours", from `from_state`), `duration`.
- `start(...)`, `complete(r, now)`, `fail(r, reason, now)`, `is_overdue(r, now)`
  (Reactivating, not flagged, `now - started_at >= 25 h`).

`app/domain/notifications.py` (pure):
- `Notification`: id, recipient (lower-case UPN), kind (`restore_completed`,
  `restore_overdue`, `restore_failed`), title, body, workspace_id, created_at,
  read_at, `dedupe_key` (`{restore_id}:{kind}:{recipient}`), `email_status`
  (`off` | `pending` | `sent` | `failed`), email_attempts, email_error.
- `for_restore(restore, owners, kind, now)` → one per recipient
  ({started_by} ∪ owners, case-insensitive), wording per kind.

## 4. Data — migration `0015` (idempotent)

- `site_restores` (tenant_id, id pk, workspace_id, workspace_name, started_by,
  started_at, from_state, state, completed_at, overdue_at, error); index on
  (tenant_id, workspace_id), partial index on state = 'Reactivating'.
- `notifications` (tenant_id, id pk, recipient, kind, title, body, workspace_id,
  created_at, read_at, dedupe_key **unique** per tenant, email_status,
  email_attempts, email_error); index on (tenant_id, recipient, created_at desc).
- Repositories (memory + Postgres): `SiteRestoreRepository` (add, save,
  open_for(workspace_id), list(workspace_ids, open_only)), `NotificationRepository`
  (`add_new` → only the ones whose dedupe_key is new — `on conflict do nothing`;
  list(recipient, limit), unread_count, mark_read(recipient, id | all),
  pending_email(limit), save_email(...)).

## 5. Email

- `app/providers/mail.py`: `GraphMailer(sender)` → `POST /v1.0/users/{sender}/sendMail`
  (`saveToSentItems: false`, plain HTML body, one recipient per message);
  `MockMailer` records messages; `MailRefused` / `MailUnavailable`.
- Settings: `NOTIFICATION_SENDER` (mailbox UPN; email off when unset),
  `APP_URL` (optional; links in email). `/health.emailConfigured`.
- **Tenant setup (needs the admin, not done by Polaris):** application permission
  **Mail.Send** with admin consent, **scoped to the sender mailbox only** (Exchange
  RBAC for Applications, or an application access policy) — otherwise the app
  could send as anyone. A shared mailbox (no licence) is enough.
- Sending: `notify` stores in-app notifications first, then tries email for the new
  ones (`pending` → `sent` | `failed`); the reconcile timer retries `failed` up to
  3 attempts. Email failure is logged, never raised.

## 6. Service changes

`archive_service`:
- `reactivate`: after the workspace is saved Reactivating, record a restore
  (unless one is open), then `_observe` as now.
- `_apply` → `_track_restore(ws, old, new, now)`:
  - old ∈ REACTIVATABLE, new ∈ {Active, Reactivating}, no open restore → start one
    with `started_by=None` (outside Polaris);
  - new = Active and a restore is open → **Restored**, notify `restore_completed`;
  - new ∈ {Recently archived, Archived} and a restore is open → **Failed**
    ("Microsoft 365 reports the site archived again."), notify `restore_failed`.
- `reconcile`: afterwards, flag overdue restores (audit "restore is taking longer
  than expected", notify `restore_overdue`) and `send_pending` emails.

`restore_service` (new): `list_restores(container, actor, open_only)` — restores for
workspaces where the actor has a role.

`notification_service` (new): `notify`, `send_pending`, `mine`, `mark_read`.

## 7. API

- `GET /site-restores?open=true|false` → `SiteRestoreOut[]`.
- `GET /notifications?limit=` → `{ items: NotificationOut[], unread }` (the caller's).
- `POST /notifications/{id}/read`, `POST /notifications/read-all` → `{ unread }`.
- 404 unknown notification (or someone else's), never 500.

## 8. UI

- `components/shared/restore-jobs.tsx` — `RestoreJobsList`: In progress / All
  toggle, table (workspace, started by, started, from, expected, state with
  "Taking longer than expected", completed/duration), polling every 30 s while any
  is in progress; empty state points to Archived items.
- `components/shared/notification-bell.tsx` — bell with unread badge, dropdown list
  (title, body, time, unread dot), "Mark all read", item click → marks read and
  opens the workspace's manage page; polls every 60 s; hidden data when no API.
  Replaces the static bells in both top bars (removes Classic's fake "4 new").
- Modern: the Restore jobs tab is enabled with `archiveOn`. Classic: a "Restore
  jobs" row in the Microsoft 365 Archive card.

## 9. Testing

Domain (state, overdue, recipients, dedupe); service (Polaris and outside
restores, completion, failure, overdue once, notifications once, email
sent/failed/retried with `MockMailer`); routes; Postgres repos on a local Docker
Postgres 16 (never Neon); Playwright walkthrough in both themes against the mock
API. Tenant end to end: reactivate the lab site and confirm the restore completes
and a notification is created; email only after the tenant setup in §5.
