# Microsoft 365 Archive for workspaces — Design

Status: **Approved; in implementation** · 2026-10-03 · Implements `requirements.md` (R1–R8, N1–N5)

## 1. Platform facts (Microsoft Learn, read 2026-10-03)

| Fact | Source |
|---|---|
| Site archive moves the whole site (libraries, lists, permissions, metadata) to a cold tier; it stops consuming active quota; content isn't directly accessible to anyone; search, Purview Content Search and eDiscovery still work. | [Overview](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-overview) |
| States: **Recently archived** (first 7 days, reactivation instant) → **Archived** (reactivation up to 24 h) → **Reactivating**. | [Archive states](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-states) |
| A group-connected site: only the site is archived; the group stays active. Hub sites must be unregistered first. Teams with private/shared channels: Graph/PowerShell archive only the main site; channel sites stay active. | [Manage](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-manage) |
| Supported templates include `GROUP#0`, `STS#3`, `SITEPAGEPUBLISHING#0`; channel sites, publishing sites, OneDrive aren't. | [Manage → Site templates supported](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-manage#site-templates-supported) |
| Reactivation is free since 2025-03-31, but newly reactivated content can't be re-archived for **4 months**. Storage is billed per GB/month only beyond the tenant's licensed quota ($0.05/GB/month in Microsoft's examples). If Archive/billing is off, new archive actions are blocked but reactivation still works. | [Pricing](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-pricing) |
| Enabling: Azure subscription → pay-as-you-go billing → Microsoft 365 admin center → Org settings → Pay-as-you-go services → Archive → SharePoint site archive. SharePoint or Global Administrator. | [Set up](https://learn.microsoft.com/en-us/microsoft-365/archive/archive-setup) |
| `POST /beta/sites/{id}/archive` → 204; `POST /beta/sites/{id}/unarchive` → 202 + `Location` to poll. Application permission `Sites.Archive.All` or `Sites.FullControl.All` (Polaris holds the latter). Beta: "not supported in production". | [site: archive](https://learn.microsoft.com/en-us/graph/api/site-archive?view=graph-rest-beta), [site: unarchive](https://learn.microsoft.com/en-us/graph/api/site-unarchive?view=graph-rest-beta) |
| `siteCollection.archivalDetails.archiveStatus` (`recentlyArchived`, `fullyArchived`, `reactivating`) is in **v1.0**. | [siteArchivalDetails](https://learn.microsoft.com/en-us/graph/api/resources/sitearchivaldetails?view=graph-rest-1.0) |
| A reported platform fault: `/unarchive` returning **423** `notAllowed`; Microsoft advised `Set-SPOSiteArchiveState -ArchiveState Active` or the admin center instead. | [Q&A 5840989](https://learn.microsoft.com/en-us/answers/questions/5840989/m365-archive-graph-call-to-unarchive-an-archived-s) |
| The tenant admin site properties carry `ArchiveStatus`, `ArchivedBy`, `ArchivedTime` (seen in this tenant's `SPO.Tenant/sites` payload, 2026-10-03). | Tenant read |

**Found in the tenant (T0, 2026-10-03, Archive not yet turned on):**
`POST /beta/sites/{id}/archive` app-only → **400** `invalidRequest`, inner error
**`featureNotEnabled`**, "You can't archive this site because Microsoft 365
Archive isn't turned on." Graph `GET /v1.0/sites/{id}?$select=siteCollection`
on an active site returns no `archivalDetails`, as designed. Facts read
app-only: template `GROUP#0`, hub flag, Teams channels.

**Found after Archive was turned on (T0/T10, 2026-10-03):** an archived site is
locked to Graph — `423 notAllowed/resourceLocked` by URL, group root and id — and
to SharePoint REST (403), so its state is read from the tenant admin API
(`SPO.Tenant/GetSitePropertiesByUrl` → `ArchiveStatus`) and its Graph id via
`/v1.0/sites/getAllSites?$filter=webUrl eq '…'&$select=id,webUrl` (the filter only
matches when `webUrl` is selected). `/unarchive` app-only worked (202) and a
Recently archived site was active in about a second. Microsoft accepted an
immediate re-archive (204): the 4-month restriction isn't enforced by Graph, so
Polaris's rule is the only guard.

**Previously unverified (now answered above):** whether `/unarchive` works app-only in this tenant; a working reactivation
fallback app-only (SharePoint tenant admin API, as already used for site labels,
or `Set-SPOSiteArchiveState` with certificate auth in the API image's pwsh);
how fast `archivalDetails` reflects a change.

## 2. Architecture

```
UI (Manage Workspace, My Workspaces, Needs attention, Archive & Restore)
   │  REST
API  routes/archive.py ──► services/archive_service.py ──► domain/archive.py (pure rules)
                                   │                               ▲
                                   ├──► repositories (workspaces: archive columns)
                                   ├──► audit
                                   └──► providers/archive.py: ArchiveProvider
                                              ├─ GraphSiteArchive (beta archive/unarchive, v1.0 status)
                                              ├─ fallback reactivator (chosen by T0)
                                              └─ MockSiteArchive (local, tests)
Timer  reconcile_archive (every 10 min) ──► archive_service.reconcile()
Timer  refresh_site_activity (existing)  ──► feeds R5 candidates
```

Follows the existing provider pattern (`build_provisioner`, `GraphWorkspaceAccess`):
a protocol, a Graph implementation, an in-memory mock, chosen in `deps.py` from settings.

## 3. Domain model (`app/domain/archive.py`, pure)

```python
class ArchiveState(StrEnum):
    ACTIVE = "Active"; ARCHIVING = "Archiving"; RECENTLY_ARCHIVED = "Recently archived"
    ARCHIVED = "Archived"; REACTIVATING = "Reactivating"

@dataclass(frozen=True)
class ArchiveRecord:            # stored on the workspace
    state: ArchiveState = ACTIVE
    archived_at: datetime | None; archived_by: str | None; reason: str | None
    reactivated_at: datetime | None; reactivated_by: str | None
    rearchive_after: datetime | None          # reactivated_at + 4 months (R2.2.7)
    suggestion_snoozed_until: datetime | None # R5.3

@dataclass(frozen=True)
class SiteFacts:                # live reads, from the provider
    template: str; is_hub: bool; has_private_or_shared_channels: bool
    archive_enabled: bool | None   # None = couldn't tell

def blockers(ws, record, facts, now) -> list[Blocker]          # R2 — every reason, not the first
def is_candidate(ws, record, now, after_days) -> bool           # R5.1
def next_state(record, observed: ObservedStatus, now) -> ArchiveRecord | None   # R4 transitions
```

`Blocker` has a code (`not_enabled`, `not_provisioned`, `in_flight`, `migrating`,
`hub_site`, `private_channels`, `cooldown`, `unsupported_template`, `unknown`) and a
plain-language message; the UI shows messages, tests assert codes.

**State machine** (Microsoft's status in brackets):

```
Active ──archive()──► Archiving ──[recentlyArchived]──► Recently archived ──(7 days | [fullyArchived])──► Archived
   ▲                                                         │ reactivate() (instant)          │ reactivate()
   └──────────────[no archivalDetails]─────────── Reactivating ◄──────────────────────────────────┘
```

Outside-Polaris changes (R4.4): `next_state` accepts any observed status from any
state and the service audits it as `actor="Microsoft 365"`.

**Workspace status.** `WorkspaceStatus` gains `ARCHIVED = "Archived"`, shown while
the archive state isn't Active, so existing lists, filters and badges pick it up
without new plumbing; the finer `archiveState` is a separate field. Certification
due and drift checks skip non-Active archive states (R6.2–3).

## 4. Data (migration `0013_workspace_archive.py`)

```sql
alter table workspaces
    add column if not exists archive_state           text not null default 'Active',
    add column if not exists archive_started_at      timestamptz,
    add column if not exists archive_started_by      text,
    add column if not exists archive_reason          text,
    add column if not exists archive_reactivated_at  timestamptz,
    add column if not exists archive_reactivated_by  text,
    add column if not exists archive_rearchive_after timestamptz,
    add column if not exists archive_snoozed_until   timestamptz;
create index if not exists workspaces_archive_state_idx
    on workspaces (tenant_id, archive_state) where archive_state <> 'Active';
```

Every column is prefixed `archive_` because `workspaces.archived_at` already
exists and means something else — a workspace retired from Polaris, which every
list query filters out (`archived_at is null`). A workspace in Microsoft 365
Archive must stay listed. (Found while implementing; the first draft of this
section reused `archived_at`.)

Idempotent statements (lesson of 0011/0012). Repositories gain
`set_archive(workspace_id, record)` and `list_in_flight()`; the memory store mirrors
both. Explicit column lists in new queries (no `select *`).

## 5. Provider (`app/providers/archive.py`)

```python
class ArchiveProvider(Protocol):
    enabled_hint: bool                                   # from M365_ARCHIVE_ENABLED
    async def facts(self, ws) -> SiteFacts: ...           # template, hub, channels, enabled
    async def archive(self, ws) -> None: ...              # raises ArchiveUnavailable / ArchiveRefused
    async def reactivate(self, ws) -> None: ...
    async def status(self, ws) -> ObservedStatus: ...     # active | recentlyArchived | fullyArchived | reactivating
```

**GraphSiteArchive**
- `archive`: `POST /beta/sites/{siteId}/archive` (204). 409/400 "already archived" → treated as success (N3).
- `reactivate`: `POST /beta/sites/{siteId}/unarchive` (202 + Location). On 423/5xx → the fallback chosen by T0; if none works → `ArchiveUnavailable` with the admin-center remedy.
- `status`: `GET /v1.0/sites/{siteId}?$select=siteCollection` → `siteCollection.archivalDetails.archiveStatus`; absent → active.
- `facts`: site template and hub flag from the SharePoint REST site properties already used elsewhere; channels from `GET /teams/{groupId}/channels?$select=membershipType` (only when the group has a Team); `archive_enabled` from T0's finding (an explicit tenant property if one exists, else "unknown until tried" and the archive call's refusal is mapped).
- All failures become `ArchiveUnavailable` (Microsoft 365 can't do it now → 503) or `ArchiveRefused` (Microsoft 365 says no, e.g. not enabled → 409), never an unhandled exception (N2). Same `_send` hardening as `GraphWorkspaceAccess`.

**MockSiteArchive** — in-memory; archive → recentlyArchived; a clock hook to move to fullyArchived; reactivate instant/deferred. Used locally and in all tests (R8.2).

## 6. Service (`app/services/archive_service.py`)

- `eligibility(container, ws_id, actor)` → `{state, canArchive, canReactivate, blockers, candidate, rearchiveAfter}`.
- `archive(container, ws_id, actor, reason)` — owner check (`can_manage`) → blockers must be empty → set `Archiving` *before* the call (so a crash mid-call is reconciled, not lost) → `provider.archive` → on success audit `archived workspace`; on failure restore the previous record, audit `failed to archive`, raise.
- `reactivate(container, ws_id, actor)` — owner check → state in {Recently archived, Archived} → `provider.reactivate` → `Reactivating` (or `Active` if status already active) → `rearchive_after = now + 4 months` → audit.
- `reconcile(container)` — for `list_in_flight()`: `provider.status` → `next_state` → persist + audit transitions; also samples Active workspaces with an `archive_state='Active'` older than a day, a few per run, to catch archives made in the admin center (R4.4) without scanning everything every time.
- `snooze_suggestion(container, ws_id, actor)` — owner only; sets `suggestion_snoozed_until`; audit.
- Guards for R6: `require_active(ws)` called from access grant/revoke, template apply, migration create, certification start.

## 7. API

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /workspaces/{id}/archive` | — | 200 eligibility + record | 404 |
| `POST /workspaces/{id}/archive` | `{reason?}` | 202 record (`Archiving`) | 403 not owner · 409 blockers (all listed) · 503 Microsoft 365 unavailable |
| `POST /workspaces/{id}/reactivate` | — | 202 record (`Reactivating`/`Active`) | 403 · 409 not archived · 503 |
| `POST /workspaces/{id}/archive-suggestion/snooze` | — | 200 | 403 · 409 not a candidate |
| `GET /workspaces?mine=true` (existing) | — | adds `archiveState`, `archiveCandidate`, `lastActivityAt` already present | — |
| `GET /health` (existing) | — | adds `m365ArchiveConfigured` | — |

Settings: `M365_ARCHIVE_ENABLED` (bool, default false), `ARCHIVE_SUGGEST_AFTER_DAYS` (180),
`ARCHIVE_SNOOZE_DAYS` (90). Timer `reconcile_archive` every 10 minutes in `function_app.py`.

## 8. UI (both themes)

- **Manage Workspace** — the disabled "Archive workspace" action becomes live for owners: opens a confirm dialog listing the consequences (R1.2) and any blockers (R2), optional reason, "Archive workspace". An archived workspace shows a banner (state, by, when, why, reactivation time) and a **Reactivate** action; access editing is disabled with "This workspace is archived".
- **My Workspaces / Home** — status badge "Archived"/"Reactivating"; a **Archive candidates** filter; row menu gains "Archive…" (owners) / "Reactivate" (archived).
- **Needs your attention** — "Archive candidate · no activity since <date>" with *Review* (opens the workspace) and *Keep active* (snooze).
- **Archive & Restore** — the Microsoft 365 *site* form becomes live (pick one of your workspaces → same confirm dialog); the **Archived items** tab lists archived workspaces with state and Reactivate. The file-level form stays a preview (Q1).
- Feature flag from `/health.m365ArchiveConfigured`; when false the actions show "Not enabled for this tenant".

## 9. Error mapping (N2)

| Condition | HTTP | Message (example) |
|---|---|---|
| Not an owner | 403 | Only the workspace's owners can archive it. |
| Blockers | 409 | Can't archive yet: it was reactivated on 3 Oct; it can be archived again from 3 Feb 2027. |
| Archive not enabled in tenant | 409 | Microsoft 365 Archive isn't turned on for this organisation. An administrator enables it in the Microsoft 365 admin center (Pay-as-you-go services → Archive). |
| Graph down / throttled / 423 with no fallback | 503 | Microsoft 365 couldn't archive the site just now. Nothing changed — try again later. |

## 10. Testing

- Domain (`tests/test_archive_domain.py`): every blocker; candidate rule incl. snooze and never-read; every `next_state` transition incl. outside changes and 7-day rollover.
- Service (`tests/test_archive_service.py`, mock provider): owner/non-owner; idempotency; failure leaves state unchanged and audits; reactivation cooldown; R6 guards on access/templates/migrations.
- Graph adapter (`tests/test_archive_graph.py`, `httpx.MockTransport`): request shapes; 204/202; already-archived; 423 → fallback; status parsing; failure mapping.
- Routes: status codes and messages (no raw 500s), using the in-memory container.
- Frontend: type-check; a Playwright walkthrough against the local mock API in both themes.
- Tenant end to end (after enablement): `scripts/e2e_site_archive.py` — create a lab workspace, archive through the API, see `recentlyArchived` in Graph, reactivate within 7 days, see Active.

## 11. Risks

| Risk | Mitigation |
|---|---|
| Graph archive APIs are beta (unsupported in production; may change). | Adapter (R8.3); status read uses v1.0; spike before build; watch for v1.0. |
| `/unarchive` 423 platform fault. | Fallback reactivator chosen in T0; failure leaves the site archived and says how an admin reactivates it. |
| Archive not enabled / billing unhealthy → new archives blocked. | Detected and explained (409); reactivation still offered (Microsoft allows it). |
| Partial archive of Teams with private/shared channels. | Blocked by R2.2.6 unless Q2 decides otherwise. |
| An owner archives a busy workspace by mistake. | Confirmation with consequences; reactivation is instant for 7 days and free. |
| Cost surprises above quota. | N5 wording; Microsoft bills only beyond quota. |
