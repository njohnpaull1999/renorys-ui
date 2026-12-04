# Site discovery, inventory and Manage Other Sites — technical design

**Status:** approved with conditions (2026-11-22) · **Date:** 2026-11-22 · **Scope:** RENORYS API (`services/api`) and web app
**Target:** 30,000–50,000 SharePoint sites per tenant · **Development tenant:** CloudAventa

**Approval (2026-11-22):**
- D1, D4 and D6 are approved as proposed.
- D2, D3, D5, D7 and D8 are approved with conditions.
- Section 19 records each condition and how the design meets it. **Where it differs from an earlier section, section 19 wins.**

**Implementation (2026-12-03, Phase 2 of the licensing and personal portal work).** Built on this design,
with these differences, each recorded in `docs/development-log.md`:

| Design | As built | Why |
|---|---|---|
| Separate "Manage Other Sites" page | Views inside Manage Workspaces (source picker: RENORYS workspaces, Sites I Own, Teams I Own, Sites I Have Access To, Teams I Belong To, Manage My Other Sites, Favourites) | The specification keeps Manage Workspaces as the one component |
| `user_group_closure` table kept by group delta | Each person's groups read on demand with Graph `transitiveMemberOf` (one paged call), cached 5 minutes | No tenant-wide group sync to build and run; nesting is Entra's own answer. The table stays in 0023, unused |
| Database lease for discovery | In-process single flight; discovery runs inside the existing tenant sync (one replica) | The API runs as one replica; a lease is needed only when it scales out |
| `sp_groups` / `sp_group_members` tables | Grants flattened straight to `site_grants` at read time | The views need only who holds what; SharePoint groups are read live when a site's groups are opened |
| Discovery budget settings | Constants: full listing every 24 h, 300 sites' permissions per 10-minute run | Settings UI can follow when a tenant needs tuning |

Code: `app/domain/inventory.py`, `app/store/inventory.py`, `app/providers/site_discovery.py`,
`app/services/inventory_service.py`, `app/api/routes/my_workspaces.py`,
`components/shared/my-workspaces/inventory.tsx`.

---

## 1. Existing-code assessment

### 1.1 What exists and what it can do for this feature

| Area | What exists today | Use for this feature |
|---|---|---|
| Manage Workspaces | List with All / Unique perms / Not scanned filters, detail tabs, access panel, group dialog, Scan / Scan all (`components/{,classic/}workspace/manage-workspace-page.tsx`) | **Unchanged.** Its detail-panel layout is the model for the Manage Other Sites detail panel. |
| Navigation | `components/app-shell/nav-config.ts`: Workspaces → My Workspaces, Create Workspace, Manage Workspaces | Add **Manage Other Sites** below Manage Workspaces (shown only when allowed). |
| Workspace records | `workspaces` table (tenant-scoped): `site_url`, `m365_group_id`, `m365_site_id`, owners, status | Links inventory sites RENORYS created (`creation_source = RENORYS`). |
| **Dormant relational model** | Created in `0001_initial_schema`, **unused by any code**: `principals` (users, unique on tenant+UPN and tenant+object id), `entra_groups`, `group_memberships` (direct edges with `valid_from`/`valid_to` history), `sync_runs`, `workspace_access_grants` | **Reuse** `principals`, `entra_groups`, `group_memberships`, `sync_runs`; they were designed for exactly this. `workspace_access_grants` is keyed to workspaces, so site grants need a new table. |
| Settings | `app_settings_service`: run-time switches in `app_records` (`app-settings`), governance-admin only, audited; Settings page sections (Workspace requests, Tenant sync) | **Reuse** the store, audit and admin rule. Extend values from booleans to typed values (times, batch sizes). New Settings section. |
| Scheduling | Azure Functions timers in `function_app.py` (every 2, 5, 10 and 30 min); uvicorn loops in `app.main` for local runs; tenant sync has run records, "Sync now" and an overlap guard (in-process lock) | **Reuse** a timer tick to drive sliced discovery work. Replace the in-process lock with a **database lease** for discovery, so overlapping jobs are prevented across processes. |
| Graph client | `GraphWorkspaceAccess._send`: token cache, 429/5xx retry honouring `Retry-After`, per-call timing (`app/timing.py`) | **Reuse** for site delta, group delta and user delta. |
| SharePoint REST client | `SharePointRest` (certificate, app-only, `Sites.FullControl.All`): 401 retry, 429/5xx with `Retry-After`, paging, timing | **Reuse** for per-site permission reads. |
| Permission parsing | `sharepoint_permissions.py`: `roleassignments?$expand=Member,RoleDefinitionBindings`, `principal_from_login` (claims to user, Entra group, M365 group, Everyone), `member_from` | **Reuse** to turn role assignments and group users into principals. |
| Unique-permission scan | Per-workspace, item-level, on demand (`permission_scan_service`) | **Unchanged.** Not part of routine discovery (no item-level scanning). |
| Group view (released) | Clickable groups, Refresh, display cache, "Enhanced group view" switch (off) | **Unchanged.** |
| Hosting | Function App on Container Apps, **Consumption** profile, 1 vCPU / 2 GiB, **min 1, max 1 replica** (UK South); Postgres on Neon; web on Vercel | Discovery shares the one API replica with interactive users, so its work must be budgeted and sliced (section 13). |
| Permissions held | Graph: `Sites.FullControl.All`, `Group.ReadWrite.All`, `User.Read.All`, `AuditLogsQuery.Read.All`, …; SharePoint: `Sites.FullControl.All` | **Everything in this design is covered. No new permission is requested.** |

### 1.2 Local commit `b37d82d` (parked on branch `reference/b37d82d-other-sites-readonly`)

- **What it was:** a governance-admin-only, read-only "Not managed by RENORYS" list under the workspace list.
- **How it worked:**
  - called `getAllSites` **live on every list request**, cached for 5 minutes in memory;
  - returned **every site in one response**;
  - read one site's admins and Owners/Members/Visitors groups live when opened.
- **Why it isn't the solution:** at 30,000 sites that is hundreds of sequential Graph pages per request and a response of several MB. It has no inventory, no per-user filtering, no effective roles, no scheduling and no Scan Now.
- **Status:** removed from `master` on 2026-11-22. It was never pushed or deployed. Production `master` = `ecbaae8`.
- **What can be reused:**
  - the system-site and OneDrive exclusion rules (`is_listable`);
  - the per-site read sequence (web plus associated groups, site admins, `GroupId`);
  - the read-only detail panel layout;
  - its tests as starting fixtures.

### 1.3 Existing versus new

| Component | Status |
|---|---|
| Manage Workspaces page, filters, scans, access panel, group dialog | Exists — unchanged |
| Settings store, audit, governance-admin rule | Exists — reused, extended to typed values |
| `principals`, `entra_groups`, `group_memberships`, `sync_runs`, `tenants` | Exist (dormant) — reused; `sync_runs` gains job columns |
| Graph and SharePoint REST clients, retry, timing, claim parsing | Exist — reused |
| Site inventory, SharePoint groups, site grants, membership closure, checkpoints, work queue | **New** (5 tables) |
| Discovery engine (initial, daily, weekly, rolling, targeted), job runner with lease | **New** |
| `/other-sites` API with server-side filtering; `/discovery` admin API | **New** |
| Manage Other Sites navigation entry, page and detail panel | **New** (reusing list, detail and badge components) |
| Settings → Workspace Discovery & Visibility | **New** section |

---

## 2. Architecture

```
            ┌──────────────── existing Function App (1 replica) ────────────────┐
 Timer (5 min) ─► Job runner ─► claims a lease on a due job (sync_runs) ─► works ≤ time budget
                    │             └─ checkpoint after each batch (discovery_checkpoints)
 Scan Now (API) ────┘ enqueues a job; returns at once
                    │
                    ├─ Site stream:    Graph sites/delta (daily) · getAllSites (initial/weekly)
                    ├─ Directory:      Graph groups/delta (members, owners) · users/delta
                    ├─ Change hints:   Graph audit log query (SharePoint permission operations)
                    └─ Site reads:     SharePoint REST per site (permissions), from a priority queue
                                        bounded concurrency + resource-unit budget per minute
                                              │ bulk upserts
                                              ▼
                               Postgres (Neon): ONE tenant-wide inventory
                                              ▲
 Manage Other Sites (page) ─► /other-sites API ─► indexed, paginated SQL filtered by the caller's principals
 Manage Workspaces          ─► unchanged (its own live reads), linked to the inventory by workspace_id
```

- **One inventory** holds every site, RENORYS-created or external. The two pages are views of it.
- **User pages never call Graph:** they read paginated, indexed rows. Microsoft 365 is called only by jobs, or by an explicit single-site refresh.
- **The job runner is time-sliced:** each timer tick does at most `budget` seconds of work, then checkpoints and releases its lease. A long initial discovery is many short slices, so it never blocks HTTP requests, survives restarts and resumes where it stopped. No new infrastructure.

---

## 3. Database schema and indexes

Every table carries `tenant_id` (referencing `tenants`), and every query filters on it.

### 3.1 Reused tables (dormant today)

| Table | Use | Change |
|---|---|---|
| `principals` | Users (object id, UPN, display name, enabled) | Add `user_type text` and `deleted_at timestamptz`. The table isn't empty today (section 19.1). |
| `entra_groups` | Entra security and Microsoft 365 groups referenced by any site | Use `id` = Entra object id; `group_kind` ∈ security, m365, mail_security; add `deleted_at` |
| `group_memberships` | Direct edges: group → user or group → group; `membership_type` ∈ member, owner; history via `valid_to` | none (indexes exist) |
| `sync_runs` | Job history and lease | Add `trigger`, `actor`, `options jsonb`, `counts jsonb`, `lease_until`, `heartbeat_at`, `next_due_at`; partial unique index: one `running` job per tenant and kind family |

### 3.2 New tables

```sql
-- The inventory: one row per site collection (sites RENORYS created and external ones).
create table inventory_sites (
  tenant_id            text not null references tenants(id),
  site_id              text not null,                 -- Graph site id "host,siteCollectionGuid,webGuid" (stable)
  site_collection_id   uuid not null,                 -- stable across renames and URL changes
  web_url              text not null,
  url_key              text not null,                 -- lower(web_url) without trailing slash, for matching and search
  display_name         text not null,
  template             text,                          -- e.g. STS#3, GROUP#0, SITEPAGEPUBLISHING#0
  site_type            text,                          -- team (no group), team (M365 group), communication, other
  m365_group_id        uuid,
  creation_source      text not null,                 -- renorys | external | unknown
  governance_status    text not null,                 -- discovered | onboarding | managed | excluded
  workspace_id         text references workspaces(id),-- set when RENORYS created it, or once onboarded
  lifecycle            text not null,                 -- active | inaccessible | denied | failed | deleted | restored
  created_at_ms        timestamptz, modified_at_ms timestamptz,
  discovered_at        timestamptz not null, metadata_verified_at timestamptz,
  permissions_verified_at timestamptz, permission_status text,  -- verified | stale | unresolved | error
  permission_hash      text,                          -- hash of the last grant set, to skip unchanged rewrites
  last_error           text, error_count int not null default 0,
  deleted_seen_at      timestamptz,                   -- first time it looked deleted (confirmed on a second signal)
  primary key (tenant_id, site_id)
);
create unique index inventory_sites_collection on inventory_sites (tenant_id, site_collection_id);
create index inventory_sites_name   on inventory_sites (tenant_id, lower(display_name), site_id);   -- keyset pages
create index inventory_sites_source on inventory_sites (tenant_id, creation_source, governance_status, lifecycle);
create index inventory_sites_verify on inventory_sites (tenant_id, permissions_verified_at nulls first);
create index inventory_sites_search on inventory_sites using gin (url_key gin_trgm_ops, lower(display_name) gin_trgm_ops); -- pg_trgm (Neon supports it)

-- SharePoint groups are site-scoped (numeric id per site).
create table sp_groups (
  tenant_id text not null, site_id text not null, sp_group_id int not null,
  title text not null, role_hint text,               -- owners | members | visitors (associated groups), else null
  is_sharing_link boolean not null default false,     -- "SharingLinks.*": item-level sharing, never site access
  primary key (tenant_id, site_id, sp_group_id),
  foreign key (tenant_id, site_id) references inventory_sites on delete cascade
);
create table sp_group_members (                       -- users or Entra groups or special claims inside a SharePoint group
  tenant_id text not null, site_id text not null, sp_group_id int not null,
  principal_key text not null,                        -- 'u:<oid>' | 'g:<oid>' | 'm:<oid>_o' (M365 owners claim) | 'everyone' | 'everyone-internal'
  primary key (tenant_id, site_id, sp_group_id, principal_key),
  foreign key (tenant_id, site_id, sp_group_id) references sp_groups on delete cascade
);
create index sp_group_members_principal on sp_group_members (tenant_id, principal_key);

-- What the site grants at site (web) level, and to whom. One row per (site, grantee).
create table site_grants (
  tenant_id text not null, site_id text not null,
  grantee_key text not null,                          -- 'u:<oid>' | 'g:<oid>' | 'm:<oid>' | 'm:<oid>_o' | 'sp:<id>' | 'everyone…' | 'admin:u:<oid>'
  role text not null,                                 -- owner | edit | contribute | read | limited | custom
  role_rank smallint not null,                        -- 6 owner … 1 limited, 0 custom (sorted separately)
  role_names text[] not null,                         -- e.g. {Full Control} or custom level names, shown as "underlying grants"
  base_permissions bigint,                            -- combined BasePermissions (low word) for custom classification
  source text not null,                               -- site_admin | role_assignment
  primary key (tenant_id, site_id, grantee_key),
  foreign key (tenant_id, site_id) references inventory_sites on delete cascade
);
create index site_grants_grantee on site_grants (tenant_id, grantee_key) include (site_id, role_rank);

-- Transitive Entra membership, materialised: user → every group they are in (directly or nested).
create table user_group_closure (
  tenant_id text not null, user_id uuid not null, group_id uuid not null,
  primary key (tenant_id, user_id, group_id)
);
create index user_group_closure_group on user_group_closure (tenant_id, group_id);

-- Delta tokens and cursors, and the targeted/rolling work queue.
create table discovery_checkpoints (
  tenant_id text not null, stream text not null,      -- sites_delta | groups_delta | users_delta | audit | enumeration
  token text, cursor jsonb, updated_at timestamptz not null default now(),
  primary key (tenant_id, stream)
);
create table site_scan_queue (
  tenant_id text not null, site_id text not null,
  priority smallint not null,                         -- 1 changed · 2 failed · 3 high-risk · 4 stale · 5 rotation
  reason text not null, due_at timestamptz not null default now(), attempts int not null default 0,
  primary key (tenant_id, site_id)
);
create index site_scan_queue_next on site_scan_queue (tenant_id, priority, due_at);
```

**Sizing (50,000 sites, about 20,000 users):**
- sites: about 50k rows;
- grants: about 5–10 per site, so 250–500k rows;
- SharePoint group members: about 10–30 per site, so 0.5–1.5M narrow rows;
- user–group closure: users × average groups, about 20k × 20 = 400k rows;
- **no user × site table:** the largest possible one, 20k users × 50k sites, is never stored.

---

## 4. Site, group and access relationship model

```
user ──(user_group_closure)──► Entra group ──(group_memberships: direct, nested; owners)──► …
  │                                │
  │                                └─ M365 group: members claim 'm:<oid>', owners claim 'm:<oid>_o'
  ▼                                ▼
site_grants.grantee_key ◄── 'u:<oid>' | 'g:<oid>' | 'm:…' | 'sp:<id>' ──► sp_groups ──► sp_group_members ('u:'|'g:'|'m:'|everyone)
site admins ─► site_grants(source = site_admin, role = owner)
```

- **A shared group is stored once.** A security group of 200 users that grants access to 1,000 sites is one `entra_groups` row, 200 membership edges and 1,000 grant rows.
- **One member change touches very little:** the edge and that user's closure rows. No site is rescanned.

---

## 5. Effective-permission calculation

### 5.1 At query time, with one indexed SQL statement

The caller's principal set `P(u)` is:

- their own key `u:<oid>`;
- every Entra group they belong to, transitively, from `user_group_closure` (both `g:<oid>` and the M365 claims `m:<oid>`, plus `m:<oid>_o` where they are an owner);
- `everyone-internal` for members, or `everyone`;
- every SharePoint group, on any site, whose `sp_group_members` contains one of the keys above, as `sp:<site>/<id>`.

The page query joins `site_grants` on `grantee_key ∈ P(u)`. It groups by site, takes `max(role_rank)`, and pages with a keyset on `(lower(display_name), site_id)`. Everything it touches is indexed by `(tenant_id, key)`. The cost grows with the caller's own grants, not with the tenant's size.

**Target:** p95 under 500 ms per page at 50k sites. It will be measured (section 17), not assumed.

### 5.2 Role classification

Roles come from permission bits (`BasePermissions` of the bound role definitions), **not from group names**:

| Role | Rule |
|---|---|
| **Owner** | Site collection admin, or `ManagePermissions` / Full Control |
| **Member — Edit** | `ManageLists` plus edit and delete items |
| **Member — Contribute** | Add, edit and delete items, without `ManageLists` |
| **Viewer — Read** | `ViewListItems` and `ViewPages`, no edit |
| **Limited Access** | Only the Limited Access level, from item or folder sharing, or `SharingLinks.*` groups |
| **Custom Permissions** | Any custom level whose bits fit none of the above (its names are shown) |

- **Limited Access never counts as site access.** It is shown with that label, and only where it is the only grant.
- **Several grants:** the summary shows the highest role, and the detail lists every underlying grant (through which group, with which level).

### 5.3 Freshness

The inventory is a cached snapshot, so access information is labelled by freshness:

- **Verified:** `permissions_verified_at` is within the cycle (30 days by default).
- **Stale:** older than the cycle, or the last read failed.
- **Unresolved:** never read.

**Nothing is granted from the cache.** "Open in SharePoint" relies on SharePoint's own authorisation, and any future sensitive operation re-checks Microsoft 365 live, as group changes do today.

---

## 6. Exact Microsoft APIs (all v1.0 or SharePoint REST; permissions already granted)

| Purpose | API | Notes, from Microsoft documentation (checked 2026-11-22) |
|---|---|---|
| Enumerate sites (initial, weekly) | `GET /v1.0/sites/getAllSites` (`@odata.nextLink`) | App-only, `Sites.Read.All` or higher. **Not stated:** `$select`, `$filter`, `$top` and page size are undocumented; template and group id aren't returned; inclusion of OneDrive isn't stated, but items carry `isPersonalSite`. All of these will be measured. |
| Daily site changes | `GET /v1.0/sites/delta` | App-only. Reports "created, updated, or deleted sites". Supports `$select`, `$top`, `token=latest`. An expired token returns **410 Gone** with a `Location` for a fresh enumeration. Renames and URL changes aren't documented, so they are detected by comparing `site_collection_id`. Deletion representation isn't documented, so it is confirmed by a second signal (section 12). |
| Group membership and ownership | `GET /v1.0/groups/delta?$select=displayName,groupTypes,securityEnabled,mailEnabled,members,owners` | Membership changes are documented. Ownership is supported through the directoryObject relationships. Page and token limits aren't stated. |
| Users added, removed, disabled | `GET /v1.0/users/delta?$select=userPrincipalName,displayName,accountEnabled,userType,mail` | Created, updated and deleted users. `accountEnabled` changes aren't stated, so they will be verified. |
| Permission-change hints | `POST /v1.0/security/auditLog/queries` (record type `sharePoint`, operation filters: group membership added/removed, site admin added/removed, permission level changes, sharing) | Asynchronous. App-only with `AuditLogsQuery.Read.All` (held). Latency and retention aren't stated, so these are **hints only**: they queue sites for targeted re-reads, and rolling reconciliation remains the backstop. Subject to daily submission limits: one query per day. |
| Per-site read (initial, targeted, rolling) | SharePoint REST on the site, 3–4 calls, or 1 `$batch`: `_api/site?$select=Id,GroupId`; `_api/web?$select=Title,WebTemplate,Configuration,Created,LastItemModifiedDate&$expand=RoleAssignments/Member,RoleAssignments/RoleDefinitionBindings`; `_api/web/sitegroups?$expand=Users`; `_api/web/siteusers?$filter=IsSiteAdmin eq true` | Read-only, certificate app-only (`Sites.FullControl.All`). The same parsing as today's scanner. |
| Single-site refresh (Scan Now) | Same as the per-site read | Updates one site and its groups. |

**Not used:** item, folder or document permission reads (out of scope), and unsupported hidden admin lists.

---

## 7. Limitations of incremental permission detection (stated plainly)

- `sites/delta` covers site creation, deletion and metadata. It doesn't cover permissions.
- `groups/delta` covers Entra and M365 membership and ownership, including nested edges, so the closure is recomputed for affected users only. This part is reliable.
- **No supported tenant-wide change feed covers SharePoint permissions:** site admins, SharePoint group membership, role assignments and custom levels. The audit log query gives hints with unspecified latency.
- SharePoint's per-site change log (`_api/site/getchanges`) would cost one call per site per day, 30–50k calls a day. It is not used daily.
- **The fallback** is targeted re-reads for audit hints and failures, plus rolling reconciliation (default 1,000 sites a day, a full cycle in about 30 days at 30k sites). Each site shows its verification time and status, so RENORYS never claims complete incremental detection of permission changes.

---

## 8. Initial discovery workflow

1. **Enumerate:** page through `getAllSites`, saving the cursor in `discovery_checkpoints('enumeration')` after each page. Upsert sites (`ON CONFLICT` on `site_collection_id`) and drop personal and system sites (the `b37d82d` rules). Mark sites `renorys` where the URL or group matches `workspaces`, otherwise `external`.
2. **Directory:** run the first `groups/delta` (full membership and owners) and `users/delta` rounds, and store their delta tokens. Keep only groups referenced by a grant or SharePoint group, plus their nested parents. Build `user_group_closure` with a recursive CTE, in bulk.
3. **Per-site permissions:** fill `site_scan_queue` with every site (priority 5). Work it under the budget in section 13. Each site is upserted transactionally: grants, SharePoint groups and members, hash, `permissions_verified_at`. Unchanged hashes skip the rewrite.
4. **Finish:** take `sites/delta?token=latest` so the first daily run starts from now.

Every step is idempotent, so an interrupted run resumes from its checkpoint and queue without duplicates.

---

## 9. Scheduling: daily, weekly, rolling

| Job | Default when activated | Work |
|---|---|---|
| **Daily incremental** | 02:00 tenant time | Sites delta, groups delta, users delta, then closure for affected users; one audit query for the last 24 h; queue the sites it flags (priority 1) and new sites |
| **Weekly reconciliation** | Sunday 03:00 | Full `getAllSites` pass: missed creations and deletions, renames; deleted-site confirmation |
| **Rolling permission reconciliation** | Daily, after the incremental job | Up to `batch_size` sites (default 1,000) from the queue by priority: changed → failed → high-risk (Everyone grants, guests, sensitive) → stale → rotation |

- **The timer:** the existing Functions timer pattern ticks every 5 minutes. A tick claims the lease of a due or running job, works for at most `slice_seconds` (default 240 s), checkpoints and releases it. A tick with discovery disabled reads one settings row and returns, so there is no background traffic.

---

## 10. Admin Scan Now

**Settings → Workspace Discovery & Visibility** (governance admins only):

- **Run incremental discovery now:** queues the daily job.
- **Refresh one site:** pick a site, then a single-site read with priority 0, done within seconds.
- **Refresh group memberships:** runs `groups/delta` and `users/delta` now.
- **Full reconciliation:** requires an explicit confirmation dialog, and is audited.

The API inserts a `sync_runs` row and returns `202` immediately. The timer, or a kick for the local process, executes it. The UI polls the job status.

**Shown on the Settings section:**
- last successful run;
- current status;
- start and finish times;
- new, updated and deleted or inactive sites;
- groups refreshed;
- errors;
- next scheduled run.

**Overlap:** a partial unique index allows one running job per tenant at a time. A second request returns the running job.

---

## 11. Settings and visibility controls

Stored in the existing app-settings store, tenant-scoped, governance-admin only, every change audited.

| Setting | Default |
|---|---|
| Discovery activated (master; nothing runs while off) | **Off** |
| Daily incremental / Weekly reconciliation / Rolling reconciliation | On / On / On (inactive while master is off) |
| Admin Scan Now available | On |
| Scheduled time (daily, weekly day and time) | 02:00 · Sunday 03:00 |
| Rolling batch size | 1,000 sites a day |
| Max concurrency (SharePoint REST / Graph) | 4 / 4 |
| Resource budget (SharePoint resource units a minute) | 40 % of the tenant's published app-only limit |
| Slice length | 240 s |
| Show Manage Other Sites to ordinary users | **Off** |
| Show Manage Other Sites to governance admins (tenant-wide view) | On |

**Behaviour:**
- **Hiding the page:** turning visibility off hides the menu entry and makes `/other-sites` return 403 for that audience. Discovery keeps running.
- **Turning a schedule off:** stops future automatic jobs; a running slice finishes its batch.
- **Inventory is kept:** disabling discovery never deletes inventory rows.
- **Both themes** read the same setting from the API.

---

## 12. Authentication, authorisation, tenant isolation, errors

- **Identity:** the caller comes from the validated Entra token (`Caller.object_id`, `tid` checked in `app.auth`). Local header mode maps the UPN to `principals`. `P(u)` is built from the **object id**, never from a client parameter.
- **Ordinary users:**
  - see only `external` or `unknown` sites where `P(u)` holds a grant (Limited Access labelled as such);
  - the detail endpoint re-applies the same check;
  - nothing else is returned (no other grantees' identities beyond the site's groups shown read-only).
- **Governance admins:**
  - get the tenant-wide view only while its switch is on;
  - their tenant-wide reads are audited.
- **Tenant isolation:** `tenant_id` sits in every key and every query, as today.
- **Errors and lifecycle:**

| Signal | Lifecycle |
|---|---|
| 404, or absent from a full enumeration | `deleted` only after a second confirming signal (`deleted_seen_at` set, confirmed on the next enumeration or delta) |
| 403 | `denied` |
| 5xx, timeout, 429 after retries | `failed`, retried with exponential backoff through the queue (`attempts`) |
| Seen again after deletion | `restored` |

- **Records are kept:** a single failure never deletes a record. Deleted sites follow the retention rules in section 19.6.
- **Delta tokens:** a 410 on a token runs a fresh enumeration for that stream, applied idempotently.
- **Leases:** each has a heartbeat, so a crashed slice is resumed by the next tick after `lease_until`.

---

## 13. Performance at 50,000 sites

**Interactive path:**
- no Graph calls;
- one SQL statement per page (section 5.1);
- `count` limited to the filtered set, cached for 60 s;
- payload of at most 50 rows × about 300 bytes;
- trigram index for "contains" search;
- keyset pagination, not `OFFSET`.

**Background path:**
- `asyncio.Semaphore` per service (default 4 and 4);
- a token-bucket budget in SharePoint resource units per minute, below Microsoft's published per-app limit (1,250–6,250 RU a minute depending on licences);
- `Retry-After` honoured, and repeated 429s pause the job;
- bulk `INSERT … ON CONFLICT` in batches of 500;
- a hash comparison skips unchanged sites;
- one shared closure rebuild per affected user set.

**Protecting interactive users:**
- the job uses at most 2 of the database pool's connections;
- slices are short;
- sites are processed in batches with checkpoints, so memory stays flat.

---

## 14. Expected Graph and SharePoint request patterns (30,000 sites; estimates to be measured)

| Activity | Graph calls | SharePoint REST calls | When |
|---|---|---|---|
| Initial enumeration | ~150–300 pages (page size not documented) | — | once |
| Initial directory | groups/delta and users/delta full rounds: about one page per 100–1,000 objects | — | once |
| Initial site permissions | — | 3–4 per site → **~100–120k** | spread over hours under the RU budget |
| Daily incremental | sites, groups and users delta: tens; 1 audit query plus polling | changed sites × 3–4 (typically hundreds) | daily |
| Rolling reconciliation | — | 1,000 sites × 3–4 = **~3–4k** | daily |
| Weekly reconciliation | ~150–300 pages | — | weekly |
| Page loads | **0** | **0** | — |

**Initial-run duration at 50 % of the smallest band:**
- 625 RU a minute, about 300 calls a minute → initial site reads take about 6–7 hours, sliced;
- at the 15,001–50,000 licence band, about 1–2 hours;
- both will be measured.

---

## 15. Azure cost control

- **No new infrastructure.** Existing timer, replica and database.
- **Incremental cost** is calculated from measured metrics and the current price sheet at implementation time. No numbers are invented here:
  - Container Apps Consumption: active vCPU-seconds and GiB-seconds of job slices, above the always-on idle replica;
  - Neon compute hours used by jobs, plus storage growth (table sizes measured at 1k, 10k, 30k and 50k);
  - Log Analytics ingestion: one summary line per slice, not per site.
- **Levers:** incremental-first, shared group resolution, a hash skip, configurable frequency and budgets, deferral when budgets are reached, short log retention.
- **Metrics recorded per job:** Graph and SharePoint request counts, sites and groups processed, duration, CPU and memory, database rows written, transactions, log lines.

---

## 16. Manage Other Sites (UI)

- **Navigation:** Workspaces → **Manage Other Sites**, below Manage Workspaces, shown only when the caller's audience is enabled. Manage Workspaces is unchanged.
- **List:**
  - search by name or URL;
  - server-side pages of 50;
  - filters for effective role and governance status;
  - columns: site name, URL, site type, your role, governance status, permissions verified (with a stale or unresolved marker).
- **Detail panel** (the Manage Workspaces panel layout):
  - site metadata;
  - your effective role and the underlying grants (which group, which level);
  - site admins;
  - Owners, Members and Visitors and other SharePoint groups;
  - M365 group owners and members;
  - freshness;
  - Open in SharePoint.
- **Read-only:** no changes in this phase.
- **Both themes:** one shared component set, as the group view does.
- **Future onboarding** ("Bring under RENORYS governance", not built):
  - the site gets a `workspaces` record linked by `workspace_id`, `governance_status` changes to `managed`, and `creation_source` stays `external`;
  - **proposal:** a managed site appears only in Manage Workspaces (with an "Originally external" badge) and leaves Manage Other Sites, so it is never shown twice;
  - `onboarding` sites stay on Manage Other Sites with a status badge.

---

## 17. Test and benchmark plan

1. **Functional (CloudAventa, real sites):**
   - local API with the app's credentials held in process memory only, `GRAPH_ENABLED=false`, and a separate local database;
   - covers: discovery of SiteFromAdminPanel and others; per-user visibility (CloudAventa and other test users); ownership; SharePoint, Entra and nested groups; adding and removing a test user (only with your approval at that point); Scan Now; settings; both themes; Manage Workspaces regression.
   - **No sites are created.**
2. **Synthetic scale:**
   - a dedicated local Postgres 16 in Docker, never Neon production;
   - a generator for 1k, 10k, 30k and 50k sites with multiple owners, 20k users, large and nested groups, direct and custom grants, Everyone grants, sharing-link groups, every governance status, and deleted sites;
   - benchmarks of the real API endpoints and `EXPLAIN ANALYZE`;
   - load of 1, 10 and 50 concurrent users;
   - measured: p50/p95, query counts (SQLAlchemy event hooks), payload sizes, CPU and memory (psutil), rows written.
3. **Discovery engine:**
   - mocked Graph and SharePoint servers with realistic latency;
   - scenarios: paging; 429 with `Retry-After`; 5xx; timeouts; 410 expired tokens; interrupted slices and resume; partial site failures; overlapping job attempts; database retry;
   - measured: interactive p95 while a job runs.
4. **Before and after:** the existing endpoints (workspaces list, access, group detail, permission scans) on the same dataset, before and after.

Results are reported per dataset size. **No claim of production readiness is made from synthetic results alone.**

---

## 18. Risks, assumptions and decisions needing approval

**Decisions requiring approval:**

| # | Proposal |
|---|---|
| D1 | Reuse the dormant `principals`, `entra_groups`, `group_memberships`, `sync_runs`, and add 5 tables (inventory_sites, sp_groups, sp_group_members, site_grants, user_group_closure, plus checkpoints and queue). One migration. |
| D2 | Effective roles computed at query time from a materialised user→group closure. No user×site table. |
| D3 | The audit log query API (`AuditLogsQuery.Read.All`, already granted) as change hints. Rolling reconciliation (1,000 a day) as the authority backstop. |
| D4 | Limited Access (item-level sharing) shown with that label but never as site access. Hidden by the default role filter; available in the filter. |
| D5 | "Everyone" and "Everyone except external users" grants make a site visible to every internal user (they do have access). High-risk priority in rotation. |
| D6 | Onboarded external sites move to Manage Workspaces only (badge "Originally external"); `creation_source` preserved. |
| D7 | Discovery runs in the existing single replica under an RU and time budget. A dedicated worker only if measurements show interactive impact. |
| D8 | `pg_trgm` extension for search (supported on Neon). Fallback: prefix search only. |

**Risks and assumptions:**
- **Undocumented API behaviour:** the `getAllSites` page size, template and group id, and OneDrive inclusion are undocumented, and are verified in step 1 of implementation.
- **Group delta at enterprise scale:** the first `groups/delta` round covers every tenant group. For very large directories it may take many pages. Mitigation: membership-only selection, sliced; or per-group `members` reads for referenced groups only, decided after measuring.
- **Audit latency:** unspecified, so audit-based detection may lag by hours.
- **Cost:** SharePoint REST per-site reads dominate cost and duration.
- **Tenancy:** one tenant per deployment today; the schema stays multi-tenant ready.
- **CloudAventa** cannot demonstrate enterprise scale. Synthetic results are indicative.

**Implementation sequence after approval:** the 13 steps of the specification, each a small reviewable change on a feature branch. Nothing is pushed, merged or deployed without your authorisation.

---

## 19. Conditions of approval (2026-11-22) and resolutions

The user's conditions follow, each with the design response. This section overrides earlier sections where they differ.

### 19.1 D1: do the reused tables fit as they are?

The live migrations (`0001_initial_schema`) were checked column by column.

**`principals`**
- **Columns that fit:** `id text` key, `tenant_id`, `upn not null`, `entra_object_id uuid`, `display_name`, `division_code` (nullable; foreign key to `divisions`), `is_active`, `last_synced_at`.
- **Indexes:** unique on `(tenant_id, lower(upn))`, and partially unique on `(tenant_id, entra_object_id)`.
- **Missing:** `user_type` and `deleted_at`.
- **Not empty:** `app/db/bootstrap.py` seeds the demo directory as `usr-<name>` rows with **CloudAventa UPNs** and no object id, and `workspaces.created_by` references them.
- **Rule:**
  - match on object id first;
  - otherwise adopt the row with the same UPN and no object id, filling in its object id;
  - otherwise insert `u-<oid>`.
  This avoids a unique-UPN clash with a seeded row.

**`entra_groups`**
- **Columns that fit:** `id text` key, `entra_object_id`, `display_name`, `group_kind`, `is_governed`, `workspace_id`.
- **Missing:** `deleted_at`.

**`group_memberships`**
- **Columns that fit:** member is either a principal or a group (check constraint), `membership_type`, and `valid_from`/`valid_to`.
- **Indexes:** partially unique on open edges.
- **Missing:** nothing.
- **No `tenant_id` column:** it is reached through the group.

**`sync_runs`**
- **Columns that fit:** `id`, `tenant_id`, `kind`, `status`, start and finish times, three counters, `error`.
- **Missing:** `trigger`, `actor`, `options`, `counts`, `lease_until`, `heartbeat_at`.

**Result:**
- one additive migration (`0023`) adds the missing columns, the new tables and the indexes;
- no column is renamed or dropped, so there are no patch migrations;
- the downgrade drops only what `0023` adds.

### 19.2 Freshness: worst-case staleness and re-verifying one site

**Worst case** for a site no change signal flags:
- the time between two rolling re-reads, which is (number of sites ÷ daily batch) days;
- plus up to one day before its turn comes up.

| Daily batch | 30,000 sites | 50,000 sites | SharePoint calls a day (3–4 a site) |
|---|---|---|---|
| 1,000 (original proposal) | **31 days** | **51 days** | 3–4k |
| **Target cycle of 7 days (new default)** | 4,286 a day, **8 days** | 7,143 a day, **8 days** | 13–17k / 21–29k |

**Why 7 days is affordable:**
- 29,000 calls is under 3 % of the smallest published daily app-only limit (1.2 million resource units), even at 1 unit per call;
- at the budgeted 300 calls a minute, it is about 1.6 hours of sliced work a day at 50,000 sites.

**Setting:** the setting becomes **"Full re-verification cycle (days)"**, default 7, minimum 1, maximum 60. The batch is derived from the inventory size, and is never under 1,000 a day.

**Audit-log hints (D3):** these only bring sites forward in the queue. The figures above are the guarantee, and the page states it ("permissions verified N days ago").

**Re-verify this site now:**
- a governance-admin action on the Manage Other Sites detail panel, as well as in Settings;
- queued at priority 0 and read within one timer tick, or at once when run locally;
- audited;
- returns the new verification time.

### 19.3 D2: nested membership is flattened at sync time, and benchmarked before any UI

- **Flattening:**
  - `user_group_closure` is rebuilt, for the affected users only, by the directory job after each `groups/delta` round;
  - a recursive CTE runs over open `group_memberships` edges, with cycle protection;
  - the page query only joins the closure. **No recursion happens at request time.**
- **Scope:** the closure holds only groups that some site references, directly or through nesting, which keeps it small.
- **Gate before UI:** a synthetic benchmark runs on a local Postgres 16 container, never Neon:
  - sizes: 30,000 and 50,000 sites, 20,000 users, nested groups, Everyone grants and sharing-link groups;
  - users: a light user, a typical user, and a heavy user (member of about 200 groups, and Everyone-heavy);
  - reported: `EXPLAIN ANALYZE` and p50/p95 for the page query.
- The UI is wired only after the user has seen those results.

### 19.4 D5: Everyone counts only at site level

`everyone` and `everyone-internal` (the claims `c:0(.s|true` and `spo-grid-all-users/<tenant>`) count as access only when:
- they hold a role assignment on the **site (web) itself** with a level above Limited Access;
- or they are a member of a SharePoint group that holds one.

They never count when:
- the binding is Limited Access only (a side effect of sharing an item);
- the group is a `SharingLinks.*` group, which marks item-level sharing.

**Usability with thousands of such sites:**
- each row shows **"via Everyone"**;
- a filter, **"Include sites shared with everyone"**, is on by default and removes them with one click;
- the summary shows "N of these are visible to everyone in the organisation";
- keyset pages of 50 keep the cost flat however long the list is.

**Detection:**
- the rolling queue gives these sites high-risk priority;
- the governance-admin view lists them as one filter.

### 19.5 D7: hard limits from day one, and a separate worker as an option

**Built in from the start:**

| Limit | Mechanism |
|---|---|
| At most one discovery slice at a time (all processes and replicas) | A database lease: the `sync_runs` row has a status of `running` and a `lease_until`, guarded by a partial unique index on `(tenant_id) where status = 'running'`. A second tick, or a Scan Now, finds the lease and does nothing. |
| A maximum duration for each slice | `asyncio.wait_for` with a slice cap (default 240 s, maximum 280 s, under the 5-minute timer). Work is checkpointed per batch of at most 50 sites, so a cancelled slice loses at most one batch, which is idempotent. |
| Kill switch without a redeploy | The Settings switch `discoveryEnabled` is checked before every batch, and the switch cache lasts 15 s, so a running slice stops within about 30 s. A second, environment-level kill (`DISCOVERY_DISABLED=true`) needs only a restart. |
| Protecting users' response times | Middleware records each interactive request's duration in a one-minute rolling window. If the p95 goes over the threshold (default 800 ms), discovery backs off for the rest of the slice. The p95 is stored on each `sync_runs` row (`counts.interactive_p95_ms`) and logged once per slice. |
| Concurrency | Four SharePoint and four Graph requests in flight at most, and two database connections at most. |

**Where the API runs:** production is **Azure Container Apps** (the Function App container, Consumption profile, one replica), not Fly. `services/api/fly.toml` is an older deployment path. On Azure, the equivalent of a separate Fly process group is a **Container Apps Job**: the same image with a cron trigger, which runs only while it works.

**Cost:**
- Microsoft's pricing page didn't display unit prices (they appear only in the calculator), so no price is quoted here.
- **What is documented:**
  - jobs are billed at the active vCPU-second and GiB-second rate from start to finish;
  - there is no idle charge and no request charge;
  - the free monthly grant is 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests per subscription.
- **Monthly usage of the worker:**

| Size | Daily work | vCPU-seconds | GiB-seconds | Within the free grant? |
|---|---|---|---|---|
| 1 vCPU / 2 GiB | ~1.6 h (50k sites, 7-day cycle) | 172,800 | 345,600 | Just below it |
| 0.5 vCPU / 1 GiB | ~1.6 h | 86,400 | 172,800 | Below it |
| Initial run, one time (any size) | 6–7 h | +25,200 for 1 vCPU | — | — |

- **Unknown:** whether the existing API already uses up the subscription's free grant. That needs a read-only look at Cost Management, which I'll do only with approval.
- **What a job would also need:** a new Azure resource and access for the job's identity to the existing secrets. Both are Azure changes, made only with approval.

**Decision:**
- the job runner has a single entry point (`python -m app.jobs.discovery`);
- it runs in-process at first, with the limits above;
- moving it to a Container Apps Job later is a deployment change, not a code change;
- the move is recommended if measured interactive p95 rises while discovery runs.

### 19.6 Data retention and cleanup

| Data | Rule |
|---|---|
| Users who leave (`users/delta` reports a deletion, or `accountEnabled` becomes false) | Set `is_active = false` and `deleted_at` straight away. Delete their closure rows straight away. Close their open memberships (`valid_to = now()`). After **30 days**, the Entra soft-delete window, delete the `principals` row and its closed memberships, unless a workspace's `created_by` references it, in which case the row is kept and its display name is kept for the audit trail. |
| Closed membership edges (history) | Deleted after **90 days**. |
| Deleted sites | Once deletion is confirmed by a second signal (section 12), the site's grants, SharePoint groups and members are deleted at once, and the site row becomes a tombstone (`lifecycle = deleted`, hidden from users). Tombstones are deleted after **90 days**. A site that comes back is rediscovered as `restored`. |
| Groups that no site references and that aren't nested in one that is | Deleted on the next directory run. |
| `sync_runs` history | **180 days**. |
| Queue and checkpoints | The queue is consumed as it is worked. Checkpoints are overwritten. |

- **Purging:** a cleanup step at the end of the daily job, under the same lease.
- **Configurable:** the retention periods are settings (minimum 7 days).
- **Disabling discovery** still never deletes rows. Retention runs only while discovery is on.

### 19.7 Visibility rule (ordinary users)

When ordinary-user visibility is on, a user sees **only sites they actually have access to**. That is, sites where their principal set `P(u)` (section 5.1) holds a grant above Limited Access:
- `P(u)` comes from the signed-in token's object id, never from a request parameter;
- `/other-sites` takes no "user" parameter;
- the detail endpoint applies the same check and returns 404 for anything else.

**Limited Access only:**
- not shown by default;
- the optional filter shows them labelled "Limited Access — no site access".

**The tenant-wide inventory** is available only to governance admins, only while their switch is on, and those reads are audited.

**Tests assert this directly:**
- a user with no grants gets an empty list, whatever the filters;
- one site's grant never leaks another site;
- a Limited-only grant is absent by default.

### 19.8 D6: what "brought under governance" means

A site is `managed` when all three conditions below hold:
1. a governance admin ran **Bring Under RENORYS Governance** (a future, audited action), which creates a `workspaces` record linked by `workspace_id`;
2. RENORYS owners and a workspace type are set on that record;
3. the first reconciliation of that workspace has succeeded.

**Between steps 1 and 3** the site is `onboarding` and stays on Manage Other Sites with a badge. **`excluded`** is an admin decision to keep a site out of RENORYS (for example, system or legal sites), and is audited.

This is design only; nothing is built in this phase.

### 19.9 D8: search

- **Extension:** `pg_trgm` with GIN indexes on `url_key` and `lower(display_name)`.
- **Availability:** `pg_trgm` is on Neon's list of supported extensions. Migration `0023` runs `create extension if not exists pg_trgm`.
- **Confirmation:** it is confirmed on the local Postgres 16. On the production Neon database it will be confirmed when the migration runs, or earlier by a read-only `select … from pg_available_extensions` if you allow me to use the production connection string.
- **Fallback:** the prefix-only fallback is dropped.

### 19.10 Revised implementation order

1. Migration `0023`, and the synthetic data generator.
2. **Role-query benchmark** at 30k and 50k sites, then report to the user (the D2 gate).
3. Job runner: lease, slice cap, kill switch and latency guard.
4. Discovery streams: enumeration, sites, groups and users delta, closure, and per-site reads.
5. Scheduling, the rolling cycle, retention, and Scan Now with re-verify.
6. `/other-sites` and `/discovery` APIs, with visibility tests.
7. Settings section.
8. Manage Other Sites page, in both themes.
9. CloudAventa functional run: local, read-only, credentials in memory.
10. The full benchmark set, then a deployment request.

Everything happens on the branch `feature/site-inventory`. Nothing is pushed, merged or deployed without the user's go-ahead.

## 20. My Workspaces views, counts and targeted updates (UAT finding, 4 December 2026)

### 20.1 What each view holds, and how they overlap

Every view and every count comes from one place: the person's grants in the central inventory (their own keys, plus every group they belong to through nesting). Each count is the number of rows in its view before search and filters. The list (`/me/workspaces`) and the count (`/me/workspaces/counts`) use the same rule.

| View | Holds | Overlaps with |
|---|---|---|
| Sites I Own | SharePoint sites where the person's highest role is Owner (site collection administrator, Owners group, Full Control, or Microsoft 365 group owner) | Manage My Other Sites, Favourites |
| Teams I Own | Teams where the person's highest role is Owner | Manage My Other Sites, Favourites |
| Sites I Have Access To | SharePoint sites where the highest role is Member or Visitor | Favourites |
| Teams I Belong To | Teams where the highest role is Member or Visitor | Favourites |
| Manage My Other Sites | Sites and Teams the person owns that RENORYS doesn't manage. They are never enrolled automatically. | Sites or Teams I Own (it is a subset) |
| Favourites | What the person starred, while they still have access | Any |
| All | Every site and Team the person has access to, each counted once | All of the above |

- **Ownership and membership don't overlap.** The highest role decides: an owner who is also a member is counted once, under "I Own".
- **All** = Sites I Own + Teams I Own + Sites I Have Access To + Teams I Belong To.
- **Home's KPIs** (Sites owned, Teams owned, Accessible) read the same counts.
- **The RENORYS workspaces table** (All, Owned by me, Needs attention) lists the workspaces RENORYS manages and the person has a role in. Its "Owned by me" counts the RENORYS workspaces the person owns or co-owns. Each of those is also in Sites I Own or Teams I Own; that view may hold more, because it includes sites RENORYS doesn't manage.

**Administrators:**

- My Workspaces stays personal for platform administrators: administration never adds a grant, so it never makes a site "owned".
- Tenant-wide lists stay in Manage Workspaces and the inventory administration views.
- The navigation badges for certifications, violations, approvals and reviews show tenant-wide work for a platform administrator. That is administrator authority, not ownership.

### 20.2 Targeted updates

**Root cause of the finding:**

- A workspace RENORYS created reached the inventory only at the next daily full listing.
- Its permissions were read only by a later verification slice.
- The RENORYS table (read from RENORYS's own records) showed it at once, but Sites I Own (read from the inventory) didn't.

**What happens now:** `inventory_service.track_workspace` updates that one workspace, at once, after each of these:

- RENORYS creates it;
- RENORYS adds or removes an owner or member;
- Microsoft 365 reports it deleted or restored;
- its archive state changes.

Each update:

1. Finds the site in Microsoft 365 by URL, which confirms it exists.
2. Writes its managed row.
3. Re-reads its permissions.
4. Forgets the cached group memberships of its people, so their views and counts change on their next read.

No tenant-wide scan runs.

Access requests already re-read the site and the requester's memberships when they complete or expire (Phase 3). Enrolment already updates the row.

**While Microsoft 365 hasn't caught up:**

- If the site can't be found yet, or Microsoft 365 doesn't yet show an owner or member RENORYS recorded, those people are kept as *provisional* grants (`renorys-owner`, `renorys-member`).
- The site shows as "Verifying with Microsoft 365", and management stays blocked.
- The workspace is re-read after 20 seconds, 1, 3 and 10 minutes. The last attempt accepts whatever Microsoft 365 shows.
- The 10-minute verification run is the backstop.
- Nothing is ever *granted* from the inventory.

**Refresh (`POST /me/workspaces/refresh`, on My Workspaces and Manage Workspaces):**

- Re-reads the person's group memberships.
- Updates each of their RENORYS workspaces that is missing from the inventory or not verified yet (at most 10, at most once every 20 seconds).
- Reloads every list and count on the page.
