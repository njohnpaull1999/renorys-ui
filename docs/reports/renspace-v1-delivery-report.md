# RenSpace V1: consolidated delivery report

**Date:** 12 December 2026 (Part 6); 9 December 2026 (Part 5); 8 December 2026 (Parts 3 and 4); 7 December 2026 (Part 2) · **Branch:** `feature/renspace-v1` (not merged, not pushed) · **UAT version:** `cf9de04`

The module is called **Workspaces** again from Part 5 onward; "RenSpace" in the earlier parts below is the name it had then.

**Status: Implemented — Pending UAT Acceptance.** Nothing in this report is production-ready.
Production was not changed, and production deployment is not authorised.

## Part 6: stabilisation, performance at scale and the ownership display correction (12 December 2026)

This section reports Phase 1 (section B) of "RENORYS — Consolidated Workspaces V1 Stabilisation and Lifecycle
Governance Delivery Specification" (received 10 December 2026), and its two addenda (received 11 December
2026). All three are saved verbatim as Part 6 of the specification.

- **Addendum A** (ownership and group membership display) was delivered as a targeted correction.
- **Addendum B** (automated recertification) is mapped onto Phase 3 and was not coded: section A's approval gate
  applies.
- **Phases 2–5** have a reuse and gap analysis only (P6.8). No lifecycle code was written.

**Status: Implemented — Pending UAT Acceptance.** Production was not changed. Technical ownership enforcement is
OFF. No ownership, membership, sharing or permission change was made in Microsoft 365. No migration was
applied, and no replica setting changed.

### P6.1 Summary

| Item | Outcome |
|---|---|
| B1 Design preserved | Navigation, names, icons, My Tasks, My Requests, the four My Workspaces tabs, themes and the inventory scope are unchanged. Browser suite passes (P6.10) |
| B2 Performance | At 10,000 and 15,000 workspaces (local PostgreSQL, measured), every target is met for people who are not administrators. Home for a person went from ~3–4 s to ~0.2 s. The administrator's uncached Home, metrics and counters remain around 2 s and need the Phase 2 date-column migration (P6.2). Request timing was added (P6.3). **These are local figures, not UAT figures** |
| B3 Administrative enrolment (N5) | Proposal only; awaiting approval (P6.4) |
| B4 Nithish / Service Administrator | Nithish's role is unverified, with steps for you (P6.5). Service Administrator separation is verified in code and tests |
| B5 Cold start (N6) | Cost estimate ≈ $24–32 a month for min replicas 1 on both apps; not changed (P6.6) |
| B6 Migration 0026 | Analysed, with a plan; not applied, not needed by this code. PostgreSQL tests run in isolation (P6.7, P6.10) |
| Addendum A | Business Owners shown apart from Microsoft 365 owners; SharePoint Owners at Full control; groups open in place with nested membership; System Account protected (P6.9) |
| Addendum B | Mapped onto Phase 3 (D4, D5, D12); not coded |

### P6.2 Performance at 10,000 and 15,000 registered workspaces (B2)

**These are local measurements, not UAT measurements.**

**Set-up:**
- **Database:** PostgreSQL 16 in Docker on a Windows laptop. There is no network latency between the API and
  the database. UAT talks to Neon over the network, so each round trip there costs more. That is why the work
  cut round trips rather than CPU.
- **Benchmark:** `scripts/bench/renspace_pg_bench.py` (`BENCH_SET=refinement`) drives the real routes in-process.
- **Seed:** `renspace_pg_seed.sql` and `renspace_pg_groups_seed.sql`:
  - **10,000 workspaces:** 10,007 workspaces and 52,207 site grants, including SharePoint-group, Entra-group,
    nested-group and Everyone grants;
  - **15,000 workspaces:** 15,007 workspaces and 78,310 grants.
- **People:**
  - an administrator;
  - an owner of 1 in 100;
  - someone who owns nothing;
  - someone whose access comes only through a nested group.
- **Samples:** for each page and person, 10 warm samples and 10 uncached samples (the per-person page cache
  emptied first).

Figures are the API's time in milliseconds, **uncached median / P95 (n = 10)**. The browser and the network
come on top. The time is the slowest of the four people unless a person is named.

| Target | Page | 10,000 | 15,000 | Met |
|---|---|---|---|---|
| My Workspaces < 2 s | All (first load) | 195 / 302 | 196 / 305 | Yes |
| | Counters | 272 / 370 | 278 / 365 | Yes |
| Tab switch < 0.5 s | Owned by Me | 186 / 318 | 184 / 192 | Yes |
| | Shared with Me | 197 / 284 | 216 / 289 | Yes |
| | Favourites | 113 / 222 | 117 / 128 | Yes |
| Search and filter < 1 s | Search by name | 168 / 179 | 176 / 196 | Yes |
| | Teams + Managed + Owner | 113 / 219 | 116 / 206 | Yes |
| | Find & Request Access | 165 / 250 | 165 / 268 | Yes |
| Details < 1 s | One workspace's access | 271 / 377 | 272 / 355 | Yes |
| Counters < 1 s | Sidebar, not an administrator | 186 / 303 | 195 / 212 | Yes |
| | Sidebar, administrator | 1674 / 2105 | 2660 / 3194 | **No**, uncached only (cached 5–6 ms) |
| Home < 2 s | Owner, nothing owned, group member | 244 / 274 | 278 / 517 | Yes |
| | Administrator | 1924 / 2916 | 2862 / 3170 | **No** |
| Admin Home < 2 s | Administrator landing: figures | 229 / 280 | 218 / 261 | Yes |
| | Administrator landing: metrics | 2400 / 2925 | 3070 / 3964 | **No**, uncached (warm 1183 ms at 10,000) |
| — | My Tasks: my requests | 319 / 532 | 318 / 363 | — |
| — | Access Reviews, one page of 50, not an administrator | 292 / 365 | 292 / 366 | — |
| — | Access Reviews, one page of 50, administrator | — | 2300 / 3704 | — |

**Before and after, at 10,000 workspaces.** The baseline is `6f96a5b`, with 5 samples per page. Its
administrator landing pages hung and were left out.

| Page (uncached median) | Before | After |
|---|---|---|
| Home, someone who owns nothing | 3046 | 188 |
| Home, owner of 1 in 100 | 3194 | 244 |
| Home, group member | 3251 | 237 |
| Home, administrator | 4055 | 1924 |
| Sidebar counters, not an administrator | 1224–1267 | 172–180 |
| Landing figures, not an administrator | 1553–1609 | 751–762 |
| My Tasks: my requests | 571–601 | 309–319 |

Some baseline samples overlapped other work on the machine, so treat the "before" column as indicative.

**Concurrency: 20 different people at once** (median / P95, ms):

| Request | 10,000, first request each | 10,000, next request | 15,000, first request each | 15,000, next request |
|---|---|---|---|---|
| `/me/workspaces?view=all` | 1317 / 1355 | 1658 / 1680 | 1496 / 1507 | 1345 / 1368 |
| `/me/workspaces?view=owned` | 1261 / 1328 | 844 / 886 | 1271 / 1279 | 1364 / 1424 |
| `/me/workspaces/counts` | 4863 / 4953 | 950 / 1007 | 6363 / 6478 | 1404 / 1488 |
| `/me/counters` | 2686 / 2791 | 93 / 112 | 4700 / 4738 | 60 / 66 |
| Access Reviews page of 50 | 390 / 411 | 727 / 748 | 601 / 622 | 576 / 599 |

The "first request each" column is 20 uncached computations at the same moment, on one laptop process. Once
each person's cache is warm, the counters answer in under 0.1 s. The baseline at 10,000 for the same 20 took
6.3 s (counts) and 7.4 s (counters) on the first request, and 4.8 s and 4.1 s on the next.

**Readings spoiled by the machine sleeping** (not used above):
- the administrator's cold landing figures at 15,000;
- one warm P95 for the group member on the unpaged Access Reviews;
- one warm P95 for the administrator's metrics.

The run was left to finish rather than restarted; every uncached reading in the table is from a clean
sequence.

**What is still slow, and why.** Everything a person who is not an administrator sees meets its target at both
sizes. Three things miss the target when the cache is cold, all for the administrator:
- the uncached sidebar counters;
- the administrator's own Home;
- the uncached administrator metrics.

Each one passes over the whole estate in Python, because due dates are stored as display text. Moving this into
SQL needs real date columns and indexes: that is the Phase 2 migration (D4/D11), so it was not done here.
Cached, the counters answer in 5–6 ms. The cache is per person and entitlement, so it never decides access.

**Revoked access is never authorised from cache.**
- Page-cache keys include the tenant, the person and a fingerprint of their whole entitlement. Changing a role
  changes the key.
- Access checks are never answered from the page cache.
- A computation that runs across an invalidation is returned to its caller but not stored (new tests in
  `test_page_cache.py`).
- Acceptance checklist 18.9 checks this in UAT.

**UAT timings.** These need someone signed in. Every API response now carries `Server-Timing: app;dur=N`
(P6.3), and acceptance checklist section 18 lists the steps.

### P6.3 Request timing (safe instrumentation)

`app/request_timing.py`, registered in `app/main.py`. For each `/api/` request (not `OPTIONS`, not `/health`)
the API:

- writes one log line through the `renorys.request_timing` logger:
  `request-timing method=GET route=/api/v1/me/workspaces status=200 ms=183 sql=5`;
- adds `app;dur=183` to the `Server-Timing` response header (after any timing the route itself reports), which the browser's developer tools show under
  **Timing**.

**What is logged.** The route is the template (`/api/v1/me/workspaces/sites/{site_id}`), never the actual path.
No user, tenant, query string, header or identifier is logged; a test checks this.

**Cost.** The SQL count is a context variable incremented by an engine event: no extra query and no extra
round trip.

**Switching it off.** `REQUEST_TIMING=off`. It is on by default. It needs no new setting in UAT and no new
permission.

**Reading it in UAT.** Container Apps sends the API's console log to the existing Log Analytics workspace.

- Query `ContainerAppConsoleLogs_CL` for `request-timing`, filtered to `ca-renorys-uat-api`.
- `parse` the `route`, `ms` and `sql` fields, then summarise with `percentile(ms, 50)`, `percentile(ms, 95)` and
  `count()` by route.
- Without sign-in, only the 401 answers appear. Signed-in timings need someone to use UAT (acceptance
  checklist, section 18).

### P6.4 Administrative enrolment (decision N5) — proposal only, deferred

Not implemented. The proposal is the one in P5.4 (explicit-only permission `workspace.enrolment.direct`, a tenant
setting off by default, only for someone who already holds Workspaces Administrator for the workspace, never
self-granted, the same mandatory governance details as an approval plus a business justification, an audit
event and notification, pending requests closed by reference and never approved by it, an optional
"two people" rule, no Microsoft 365 permission change). Part 6 adds:

- **Reuse:** `enrolment_service.py` already holds the approval path (`decide`), the governance details and
  onboarding (`plan`, `_onboard`) and the history event (`_event`). Administrative enrolment would be one new service function that calls the
  same validation and writes the same enrolment, with `origin = "administrative"`, rather than a second code
  path. No migration is needed (the origin goes into the existing audit detail).
- **Size:** about one day: endpoint, permission and setting, an action in Workspace Registration, API and
  browser tests (allowed, refused without the permission, refused when off, refused to the requester's own
  Service Administrator role, pending request closed by reference).
- **Status:** deferred until the product owner approves N5. Recorded as deferred in the feature register.

### P6.5 Nithish's effective approval rights (B4) — **unverified**

Not verified. Nithish's role is held in the UAT database (an RBAC assignment), and there is no authorised
read-only route to it from here: reading the database needs the `database-url` secret (forbidden), and the
Administration pages need a signed-in session, which an automated run cannot have (no MFA bypass, no stored
password). What is known: Nithish is in neither `GOVERNANCE_ADMINS` nor `RENORYS_LICENSING_ADMINS` (Part 5), so
the approval right must come from an RBAC assignment, directly or through a group.

**Steps for the product owner (read-only, about two minutes):**

1. Sign in to UAT as a Service Administrator or Platform Administrator.
2. **Administration → Users & Access → Users**, search for Nithish, open the person.
3. **Assigned Roles** (and **Effective Permissions**) list each assignment: role, scope (tenant, division or
   workspace), state and whether it comes from a group. **Assignment History** shows who created it and when
   (the assignment's origin).
4. **Explain access** on the same page: choose the permission "Decide site enrolments"
   (`workspace.enrolment.approve`) and, optionally, the workspace of the pending request. The answer shows
   each layer (licence, entitlement, eligibility, role grant) and names the assignment that grants it.
5. **Audit History** on the same person confirms the change that created that assignment.

Record the role, scope and origin in the acceptance checklist (section 18, item 18.6). Nothing should be
changed; if the assignment was not intended, removing it is the product owner's decision.

**Service Administrator separation — verified (code and tests, not live).** The Service Administrator role
holds no `workspace.*` permission, so it never inherits enrolment approval
(`test_the_service_administrator_role_decides_no_workspace_request`, new), and a Service Administrator cannot
assign a role to themselves (`rbac_service.py`, "Ask another Service Administrator"; existing tests in
`test_rbac.py`). Both pass on the final tree.

### P6.6 UAT cold start (decision N6) — cost review, no change

**Current configuration (read with `az containerapp show`, 10 December 2026):**

| | `ca-renorys-uat-web` | `ca-renorys-uat-api` |
|---|---|---|
| Region | UK South | UK South |
| Plan | Consumption (environment `cae-polapi-perrm346wmhua`) | Consumption |
| CPU / memory per replica | 0.5 vCPU / 1 GiB | 0.5 vCPU / 1 GiB |
| Min / max replicas | 0 / 1 | 0 / 1 |

**Proposal:** min replicas 1 on both apps, max unchanged at 1. A replica is then always running, so the first
request after a quiet period no longer waits for a container to start (the cold start seen in UAT).

**Price basis:** Azure Retail Prices API, Azure Container Apps, Standard consumption meters, UK South, USD
(queried 10 December 2026): vCPU active $0.000034 per second, vCPU idle $0.000004 per second, memory
$0.000004 per GiB-second (active and idle), requests $0.40 per million. The GBP query returned no usable price,
so figures are in USD; at about $1.27 to £1 they are roughly 21% lower in pounds. Each subscription also has a
monthly free grant (180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests) that the current
scale-to-zero usage may already partly consume.

Per replica of 0.5 vCPU and 1 GiB: idle $0.000006 per second, active $0.000021 per second. Over a 730-hour
month:

| Assumption | Web + API, per month |
|---|---|
| Increment if the extra hours are billed at the idle rate (the expected case: both replicas idle outside testing) | **≈ $24–32** (≈ £19–25) |
| Both replicas always billed as active (worst case) | ≈ $110 (≈ £87) |
| Part of the free grant, if not already used | ≈ $2–8 less |

**Why it is uncertain.**

- Idle pricing applies only while a replica is below the idle thresholds (no requests being processed, very
  low CPU and network use).
- The API runs scheduled work while it is up: tenant sync every 10 minutes, the reconciler and activity
  refresh, the licence monitor every 15 minutes, and directory sync when due. Today these run only while a
  replica is awake. With min 1 they run around the clock, so some of those seconds bill at the active rate.
  Health probes add a small amount too.
- **Database:** the scheduled work keeps querying Neon. If the Neon plan bills compute by the hour and
  suspends when idle, Neon may no longer suspend, which is an additional cost outside Azure. The Neon plan
  was not read.
- **Microsoft Graph:** the API's scheduled sweeps also make more calls. There is no licence cost, but they
  count towards Graph throttling.
- **Behaviour:** the scheduled sweeps (including the existing removal of guest access past its end date)
  would run on time rather than only when someone wakes the app. That is the designed behaviour, but in UAT
  it has so far run only intermittently.

**How to revert after UAT:**
`az containerapp update -n <app> -g rg-polaris-api --min-replicas 0` for each app. This creates a new revision
with the same image and settings. No data is affected.

**Not changed.** Replica settings stay at min 0 until the cost and configuration are explicitly approved.

### P6.6a N6 detailed cost assessment from the deployed configuration and actual billing (12 December 2026, read only)

Nothing was changed. The sources were all read only:
- `az containerapp show` and `az containerapp env show`;
- Azure Monitor metrics for the last 30 days (`Replicas`, `UsageNanoCores`, `WorkingSetBytes`, `Requests`);
- the Consumption usage records of the subscription, read with the `rg-polaris-api` filter.

The UAT apps were created on 4 December, so actual cost covers about 8 days. Cost Management's query API was
throttled (429), so the usage records were read instead.

**Deployed configuration (both apps the same):**

| | `ca-renorys-uat-web` | `ca-renorys-uat-api` |
|---|---|---|
| Plan | Consumption workload profile, environment `cae-polapi-perrm346wmhua`, UK South, not zone-redundant | The same |
| Per replica | 0.5 vCPU, 1 GiB | 0.5 vCPU, 1 GiB |
| Replicas | min 0, max 1; default HTTP scaling (no custom rules); cooldown 300 s | The same |
| Measured use while running (30 days) | 0.0026 vCPU average (0.5% of its allocation), 152 MiB memory | 0.0098 vCPU average (2%), 235 MiB memory |
| Running time since 4 December | 13 replica-hours (≈ 49 h a month) | 100 replica-hours (≈ 371 h a month, about half of all hours) |
| Requests in 30 days | 2,132 | 37,951 |

**Rates actually billed** (UK South, from the usage records): pay-as-you-go, priced in USD and invoiced in GBP at
the record's exchange rate of 0.7625. There is no discount and no free grant left, because the subscription's
monthly free grant is used up by the `func-polapi-perrm346wmhua` Function App (hosted on Container Apps, about £46 of compute in the last 30 days). So UAT
pays from the first second.

| Meter | USD | GBP (× 0.7625) |
|---|---|---|
| vCPU, active | $0.000034 per vCPU-second | £0.0000259 |
| vCPU, idle | $0.000004 per vCPU-second | £0.0000031 |
| Memory, active and idle | $0.000004 per GiB-second | £0.0000031 |
| **One replica of 0.5 vCPU + 1 GiB, active** | **$0.0756 an hour; $55.19 for a 730-hour month** | **£0.058 an hour; £42.08 a month** |
| **The same, idle** | **$0.0216 an hour; $15.77 a month** | **£0.016 an hour; £12.02 a month** |

**Actual cost so far** (4–12 December, usage records):

| | Web | API | Both |
|---|---|---|---|
| Billed so far | £0.79 | £5.76 | £6.55 |
| Monthly run-rate at the current pattern | ≈ £2.81 | ≈ £21.38 | **≈ £24.19** |

Every UAT second so far was billed at the **active** rate. With min replicas 0, any running replica is billed as
active, even while it is waiting.

**Monthly cost with min replicas 1 on both apps:**

| Scenario | Web | API | Both | **Extra in GBP** |
|---|---|---|---|---|
| Today (min 0), run-rate | £2.81 | £21.38 | £24.19 | — |
| **Min 1, replicas billed idle whenever not in use** (expected) | £14.03 | £27.29 | £41.32 | **+£17.13** (≈ +$22.5) |
| **Min 1, worst case: always billed active** | £42.08 | £42.08 | £84.16 | **+£59.97** (≈ +$78.7) |
| Running only during working hours (Mon–Fri 08:00–18:00 UK), otherwise as today | £14.44 | £27.60 | £42.04 | **+£17.85** (≈ +$23.4) |

**Assumptions behind the earlier figures, and corrections.**

- **"≈ $24–32" (P6.6)** was both apps held for a whole 730-hour month at the idle rate (2 × $15.77 = $31.54).
  The lower end allowed for hours already paid at the active rate. It was made before the usage was read. The
  actual increment at the idle rate is **≈ $22.5 (£17.13)**, slightly lower, because:
  - the API already runs about half the month, at the active rate;
  - the free grant is not available to offset it.
- **"≈ $110" (P6.6)** was the **total** for both apps billed active for a whole month (2 × $55.19 = $110.38,
  £84.16). It is not the increment. The increment over today's run-rate is **≈ $79 (£59.97)**.
- **Whether an idle replica is billed idle** depends on Microsoft's idle thresholds: very low CPU and network use
  in every container, and no requests being processed.
  - The web is likely to qualify (0.0026 vCPU on average).
  - The API is borderline. It averages 0.0098 vCPU while running, and its scheduled work (tenant sync every
    10 minutes, the licence monitor every 15 minutes, the reconciler, directory sync) would run around the clock
    with min 1. Some of those seconds would bill as active.

  So the realistic increment is **between £17 and about £30 a month**, with £60 the ceiling.
- **Not included above:**
  - Neon: the API's scheduled work would keep querying the database around the clock, which may stop Neon from
    suspending. The Neon plan was not read.
  - More Microsoft Graph calls: no charge, but they count towards throttling.
  - Shared costs that do not change with N6: the container registry (Basic, about £3.59 for 28 days, also used by
    `func-polapi-perrm346wmhua`) and log ingestion (negligible).
  - The usage window was a heavy testing week, so the "today" baseline may be higher than a quiet month.

**Working hours only, and scale to zero outside them: yes, without code.** Container Apps accepts a KEDA **cron**
scale rule. For example: time zone `Europe/London`, start `0 8 * * 1-5`, end `0 18 * * 1-5`, desired replicas 1.

- **Keep an HTTP rule alongside the cron rule.** Defining any custom rule replaces the default HTTP rule, and
  without an HTTP rule a request outside working hours would not wake the app.
- **Min replicas stays 0.** The app stays up during the window and scales to zero after the 300 s cooldown
  outside it. The `Europe/London` time zone follows British Summer Time automatically.
- **Trade-offs:**
  - Replicas kept up by a cron rule are not "minimum replicas", so Microsoft bills them at the **active** rate.
    The cost is therefore predictable (≈ +£17.85 a month) but not cheaper than min 1 when idle billing applies.
  - The first request outside working hours still has the 20–25 s cold start.
- **The change itself:** a scale-rule change on each app creates a new revision with the same image and settings.
  It can be reversed by removing the rule.
- **Alternative, not recommended:** a scheduled job switching `minReplicas` between 1 and 0 twice a day. It
  creates two revisions a day and needs an automation identity with write rights.

**Options, for the decision:**

| Option | Extra a month | Cold start | Notes |
|---|---|---|---|
| Keep min 0 | £0 | Every time UAT has been idle for 5+ minutes | Today's behaviour |
| **Cron, working hours only** | ≈ £18, predictable | Outside working hours only | No change to always-on background work outside hours |
| Min 1 on both apps | ≈ £17–30, up to £60 | Never | Scheduled sweeps run on time, around the clock; possible Neon effect |
| Min 1 on the web only | ≈ £11 | Still on the API (most of the wait) | Little benefit |

**No configuration was changed.**

### P6.7 Migration 0026 (B6)

**Contents.** `0026_workspace_owner_lookup.py` adds one index:
`create index if not exists workspace_owners_upn on workspace_owners (lower(upn), workspace_id)`.
Downgrade: `drop index if exists workspace_owners_upn`. No column, no data change.

**Dependencies.** Revises `0025` (registered workspaces) and needs only the `workspace_owners` table (present
since the early migrations). Nothing depends on it.

**UAT schema.** Expected at `0025`. `0026` was written after the last UAT migration, and every UAT deployment
since has been image-only. This could not be confirmed directly: the revision table needs the `database-url`
secret, which may not be read, and `/health` reports `databaseReady: true` but not the revision.

**Why it was not applied.** Applying any migration needs approval, and none was given. Image-only
deployments never run migrations, and the API does not migrate at start-up.

**Compatibility.** The application works with or without the index: the queries are the same, only slower
for "workspaces this person owns" (Guest Access and owner-scoped lists). Part 6's code adds no schema
requirement: the new queries use existing tables and indexes. So the image deployed in Part 6 runs at `0025`
or `0026`, and so do the previous images.

**Data risk.** None to data.
- `create index` (not `concurrently`) blocks writes to `workspace_owners` while the index builds. At UAT
  volume (hundreds of owner rows) that is milliseconds.
- Runs inside the Alembic transaction; if it fails, nothing changes.

**Required?** Not for correctness. It helps at scale: at 10,000+ workspaces the owner lookup otherwise reads
every owner row. It is recommended before any large tenant, and optional for UAT.

**Plan, if approved:**

1. **Backup.** Create a Neon branch (instant, copy-on-write) or take a point-in-time restore marker
   immediately before.
2. **Check.** Confirm the current revision with `alembic current`, and confirm that `alembic upgrade 0026 --sql`
   prints only the one `create index` statement and the version update.
3. **Apply.** Run `alembic upgrade 0026` from a trusted workstation using the `database-url` value. The value
   is read into the environment by the operator and never printed.
4. **Validate.**
   - `alembic current` shows `0026`.
   - `select indexname from pg_indexes where indexname = 'workspace_owners_upn'` returns one row.
   - `/health` reports `databaseReady: true`.
   - Guest Access and My Workspaces "Owned" load.
5. **Roll back** if needed: `alembic downgrade 0025`, which drops the index only. No image change is needed in
   either direction.
6. **Roll forward:** a later revision simply follows `0026`.

**PostgreSQL tests.** The 33 PostgreSQL-only tests (`test_repositories.py`, `test_inventory_pg.py`,
`test_directory_pg.py`) and the new `test_session_ping.py` were run in isolation. They ran against a throwaway
local PostgreSQL database (`renorys_skiptest`, Docker), migrated from empty to `0026`. Results are in P6.10. The
skips in the normal run are those same tests, which skip when no PostgreSQL URL (`DATABASE_URL`,
`INVENTORY_PG_URL`, `DIRECTORY_PG_URL`) is set. With the URLs set, none skip.

### P6.8 Phases 2–5: reuse and gap analysis, proposed sequence (no lifecycle code written)

From reading the code (not from live tests). **Live** below means the feature is integrated with Microsoft 365
when `GRAPH_ENABLED` is on, as it is in UAT. **Recorded only** means it is stored and shown in the application
but not sent or applied anywhere.

| Item | Reuse | Gap | Dependency or risk |
|---|---|---|---|
| D2 Business and technical ownership | `RENORYS_OWNERSHIP_MODEL` (default `native`); `ownership_service` (read, preview, reconcile, rollback; never runs on its own); `standalone_ownership_service`; the `RENORYS_OWNERSHIP_PILOT_WORKSPACES` and `RENORYS_ADMIN_OWNERSHIP_CHANGES` settings (empty or off) | A written review of every enforcement route (private and shared channels, sharing links, site collection administrators) | Enforcement stays OFF; any reconciliation against live resources needs authorisation |
| D3 Owner validity monitoring | Directory sync stores `account_enabled` and deletions (full sync every 6 h); owner replacement already refuses disabled or guest owners (`workspace_change_service._validate`); `OWNER_REPLACE` requests and the audited administrator exception; migration `0026` (owner lookup) | Nothing checks existing owners against the directory. No delta query, ownership-attention flag, orphaned-workspace queue or remediation task | Detection is only as quick as the sync interval. A delta query needs no new permission (User.Read.All is held). `0026` is needed at scale |
| D4 Renewal and recertification | `governance_service.certifications` and `complete_review`; months per classification (`app_settings_service`); `CERTIFICATION_DUE` status; review-scope checks; "Changes requested" and "Escalated" states | Addendum B: automatic scheduling at 12 / 8 / 4 months, emails to both Business Owners, a My Tasks task, and the seven-stage guided recertification with groups opened in place (reusing P6.9). Also: staged wizard with save and resume; intervals in days; blocking sign-off while an owner is invalid; policy version on each record; registered-only state | Due dates are stored as display text. A migration for real date columns and indexes is needed for 15,000 workspaces |
| D5 Notifications and escalation | `notification_service.notify` (deduplicated, retried), `remind_certifications` (one notice when due, one when overdue); Graph `sendMail` mailer | Configurable number, interval and lead time of notices; escalation recipients; templates; deep links to a task; cancelling reminders once renewed | Email is **recorded only in UAT** (no sender configured). Real email needs `NOTIFICATION_SENDER` and Mail.Send, scoped to that mailbox |
| D6 Workspace locking | The archive pattern (reversible, recorded runs) and the ownership rollback records | **Nothing exists**: no lock, unlock or read-only state | The SharePoint lock state and Teams/Group access APIs must be validated first. Likely needs SharePoint administration rights; testing needs authorisation |
| D7 Guest creation | Guest-domain rules; adding an existing directory guest to a workspace | **No invitation code** (by design so far: "RENORYS never … invites"); bulk entry, duplicate detection, per-guest results | Needs **User.Invite.All** (new consent); the tenant's external collaboration settings apply |
| D8 My Guest Users | `GET /me/renspace/guests` and the Guest Access page (built from RENORYS records); sponsors and expiry per workspace | A guest identity record (sponsors, invitation state, renewal) | Directory sync already stores the user type |
| D9 Guest renewal | Guest access end dates and `lapse_guests` (per workspace, live) | A guest identity renewal cycle and sponsor validity checks | — |
| D10 Guest disablement and re-enablement | — | **Nothing exists** | Needs **User.EnableDisableAccount.All** (or User.ReadWrite.All) and possibly User.RevokeSessions.All. These are tenant-wide actions; testing needs authorisation |
| D11 Lifecycle policies | Audited settings records, the Settings page, the "applies at the next cycle" pattern | Versioned workspace and guest policies, dry-run preview, timing validation | Probably part of the same migration as D4 |
| D12 My Tasks | `my_work_service` (several sources, ownership change approvals already included); the three-tab My Tasks page | Renewal, remediation, guest and unlock task types; priority and due-date filters; authorisation-checked deep links | Must keep the Part 5 rule (each item once, no nested tabs) |
| D13 Monitoring and reporting | Governance pages (certifications, access reviews, violations), the Home "needs attention" list, `page_cache` | Counts for overdue, locked, orphaned and invalid-owner workspaces, guests, and failed enforcement | — |
| D14 Architecture | Background loops (reconciler, 10-minute tenant sync, directory sync); PostgreSQL advisory locks (`records.lock`); the generic `app_records` table | **No durable job queue**: needed for enforcement retries and idempotency at scale | Under scale-to-zero the loops run only while UAT is awake (see N6) |

**Graph application permissions held today** (from `services/api/README.md` and the permission check list):
Group.ReadWrite.All, User.Read.All, Directory.Read.All, Sites.FullControl.All (with a certificate for
SharePoint REST), Team.Create, TeamSettings.ReadWrite.All and GroupMember.ReadWrite.All. Mail.Send is optional.
**Not held, needed later:** User.Invite.All (D7), User.EnableDisableAccount.All or User.ReadWrite.All, and
User.RevokeSessions.All (D10). AuditLog.Read.All is needed if sign-in activity is wanted, and SharePoint
administration rights for locking (D6). Each needs explicit consent approval. None was requested.

**Proposed sequence.** Each phase ends with its own approval gate, as section A requires.

- **Phase 2: foundation, recorded only, no new permission.**
  - D11 policy model, settings and migration, with dry-run preview.
  - D3 owner validity detection (delta sync, flags, orphan queue) feeding D12 remediation tasks.
  - D13 counters.
  - Nothing is enforced; notifications are recorded only.
- **Phase 3: renewal.**
  - D4 staged renewal wizard on the existing certification and review code.
  - D5 notice scheduler and escalation on `notify`. Real email only if a sender and Mail.Send are approved.
  - D12 renewal tasks and deep links.
- **Phase 4: guests.**
  - D8 guest identity inventory and D9 renewal (read only).
  - Then D7 invitation, after User.Invite.All consent.
  - Then D10 disable and re-enable behind an off-by-default setting, after consent and authorisation for test
    accounts.
- **Phase 5: enforcement.**
  - D6 workspace lock and unlock behind an off-by-default setting, after validating the Microsoft APIs on a
    test site.
  - D2 technical ownership enforcement last, with authorised reconciliation.
  - Full UAT scenarios (D16) and scale validation.

Phase 2 can start as soon as it is approved: it needs no new consent and changes nothing in Microsoft 365.

### P6.9 Ownership and group membership display (addendum A)

This is a display correction to existing screens. It is not a redesign and adds no new permission engine.
No ownership, membership, sharing or permission was changed anywhere, and technical ownership enforcement
stays OFF.

**What the UAT screenshots of FA-TrudoProject-INT showed, and why.** The live workspace was not read again:
that needs a Graph credential or a signed-in session, and neither is available to an automated run. So this
investigation is **unverified against the live tenant**. The causes were found in the code, against the
tenant shapes recorded in the tests. The issues were:

| Seen in UAT | Cause |
|---|---|
| The SharePoint Owners group shown at "Edit" | The library role mapping read Graph's `owner` role as Edit. It is SharePoint Full Control |
| Business Owners appeared to be "whoever owns the Microsoft 365 group" | The panel listed Microsoft 365 group owners under the Business Owners heading. Business Owners are a RENORYS record (Primary and Secondary), held separately |
| Opening a group gave a dialog with its own Owners and Members tabs, and the group inside it opened another dialog | Groups opened only in the Manage members dialog. The Owners and Members claims, which are the Microsoft 365 group's owners and members, showed as unexplained entries |
| System Account (`SHAREPOINT\system`) could be offered for removal | It was protected only in the demo provider, not the real one |

**What changed.**

- **People and groups** now lists, in order:
  - **RENORYS Business Owners**: Primary, then Secondary, from the RENORYS record. Each row says what the person
    also holds in Microsoft 365. The section says plainly that this is a RENORYS responsibility, not a Microsoft
    365 permission.
  - **Microsoft 365 group owners** and **members**: native Microsoft 365 group membership.
  - **SharePoint groups**: Owners, Members and Visitors at their real level (Full control, Edit, Read).
  - **Technical owners** (when a technical identity holds ownership) and **additional groups**.
- **Groups open in place.** Select a group to see who is in it, inline, in:
  - Manage Workspaces, in both themes;
  - the unique permissions sheet;
  - the access review dialog ("Who has access here").

  Each level shows:
  - the source and the number of direct members;
  - nested groups, which open in turn, up to six levels, with repeated groups not shown twice;
  - "Direct" against direct members and "Through this group" against people reached through a claim;
  - **Everyone**, which resolves the full membership on request and says when the result is partial.

  Membership is read only when a group is opened, never at page load.
- **States are explicit:** "Nobody is in this group", "Not shown" (no permission to read it, or it no longer
  exists) and "Not resolved" (an error, with Retry).
- **Protected members:** the Owners and Members claims and System Account carry a lock and cannot be removed.
  Add, Remove and Contact are unchanged. "Manage members" still opens the existing dialog for changes.
- **Reused, not duplicated.** The inline view uses the existing group endpoints (`getGroup`,
  `getEffectiveMembers`) and the existing group service. The API changes are:
  - the Full control mapping;
  - the claim and System Account locks;
  - the Business Owners list on the access answer.

**Platform limitations.**

- **Business Owners and native Microsoft 365 rights.** Under the native model, used in UAT, Business Owners are
  also Microsoft 365 group owners, so they can still change membership directly in Teams and SharePoint. Under
  the intended separated model a technical identity would hold Microsoft 365 ownership instead. That is not
  enforced in this deployment (enforcement OFF), so native Teams and SharePoint controls are not restricted and
  have not been verified against that model.
- **What Microsoft allows to nest.** Microsoft 365 groups cannot contain groups. SharePoint groups cannot
  contain SharePoint groups. Only Entra security groups nest. The view shows nesting wherever the platform
  allows it.
- **Not shown here:**
  - sharing links and item-level unique permissions, which are in the unique permissions sheet;
  - private and shared channel membership, since each channel has its own site;
  - site collection administrators.
- **Large or hidden groups.** "Everyone" can be partial for very large or deeply nested groups, and says so.
  Groups the reader cannot see show "Not shown" rather than an empty list.

**Evidence.**

- Before and after screenshots of the same workspace, in both themes (P6.12). The "after" pictures show the
  Owners, Members and Visitors groups opened in place.
- **API tests:**
  - Owner maps to Full control.
  - The site groups carry their claims.
  - System Account and both claims are locked, and System Account cannot be removed from the Owners group.
  - The access answer lists Business Owners as Primary and Secondary.
- **Browser test** (`manage-workspace.spec.ts`, Modern and Classic):
  - two Business Owners, Primary then Secondary;
  - Full control shown;
  - the Owners group opens in place with no dialog;
  - System Account is protected;
  - the claim resolves to Eleanor and James;
  - Visitors shows Tom;
  - the group closes again.

### P6.10 Tests (final tree, 12 December 2026)

| Suite | Result |
|---|---|
| API, full (`pytest`) | **1418 passed, 34 skipped** |
| PostgreSQL only, in isolation (`test_repositories.py`, `test_inventory_pg.py`, `test_directory_pg.py`, `test_session_ping.py`) | **34 passed**. Run against the throwaway local database `renorys_skiptest`, migrated to `0026`. These are the 34 the full run skips |
| Browser, full (`npx playwright test`, against the local API and web on the new code) | **86 passed, 2 skipped, 0 failed** (24.7 min) |
| Type check (`tsc --noEmit`) | Clean |
| Design check | The same 2 older findings in `restore-jobs.tsx`; nothing new |

**New tests:**
- `test_request_timing.py`;
- `test_session_ping.py` (PostgreSQL);
- the concurrent-miss tests in `test_page_cache.py`;
- "a person's Home never reads the whole estate" in `test_personal_home.py`. This test was checked against the
  old code, where it fails;
- the Service Administrator separation test in `test_rbac.py`;
- System Account and claim protection in `test_permissions.py`;
- Full control and Business Owners in `test_workspace_access.py`;
- the People and groups browser test, in both themes.

**One failure on the first full browser run, explained.** On the first run, 85 passed and
`create-workspace.spec.ts` "completes the governed create path" failed: the primary owner stayed "Awaiting…".

The cause was the test set-up, not the code. The local web server had been restarted without
`NEXT_PUBLIC_POLARIS_DEV_USER`. CI sets it, because local runs have no sign-in to say who is acting.

With it set, the spec passed (4 of 4), and the **whole suite was then run again from the start**. That second run
is the result in the table.

### P6.11 UAT deployment

- **Procedure:** `deploy/uat/deploy-uat-image.sh cf9de04`, run once. It is image-only: no secret was read, no
  setting changed, and no migration was run. ACR runs `db4s` and `db4t` succeeded.
- **Revisions:**
  - API `--0000025` → `--0000026`;
  - web `--0000023` → `--0000024`.

  Both are on `cf9de04`, Healthy, with 100% of traffic.
- **Verified after the deployment:**
  - `/health` is ok, with `databaseReady: true`.
  - `/api/v1/me/workspaces`, `/me/counters` and `/me/home` return 401 without a sign-in, and each carries
    `Server-Timing: app;dur=N`.
  - The web returns 200.
- **Settings and scale unchanged:**
  - 35 setting names and 4 secret names;
  - `LOG_LEVEL` is INFO, so request-timing lines reach Log Analytics without a change;
  - no `RENORYS_OWNERSHIP_MODEL`, so ownership enforcement is OFF;
  - min replicas 0, max 1.
- **Rollback:** run `deploy/uat/deploy-uat-image.sh 5f72fb9`. No schema change is involved: the image works at
  `0025` or `0026`.

### P6.12 Screenshots

The same workspace (FA-ProjectCedar-CONF, local demo data) in Manage Workspaces → People and groups, in
`docs/reports/renspace-v1/`:

| | Modern | Classic |
|---|---|---|
| Before (`6f96a5b`) | `part6-access-before-modern-1-people-and-groups.png` | `part6-access-before-classic-1-people-and-groups.png` |
| After | `part6-access-after-modern-1-people-and-groups.png` | `part6-access-after-classic-1-people-and-groups.png` |
| After, Owners, Members and Visitors opened in place | `part6-access-after-modern-2-groups-expanded.png` | `part6-access-after-classic-2-groups-expanded.png` |

### P6.13 Decisions needed from you

| # | Decision | Where |
|---|---|---|
| N5 | Build administrative enrolment (about one day) or not | P6.4 |
| ~~N6~~ | **Decided 13 December 2026:** keep UAT minimum replicas at 0; no infrastructure change. Consequence for scheduled work: P6.18, gate G4 | P6.6, P6.18 |
| N7 | Apply migration `0026` to UAT (optional now, recommended before any large tenant) | P6.7 |
| N8 | Approve Phase 2 (foundation, recorded only, no new permission), and the scheduling of addendum B within Phase 3 | P6.8 |
| N9 | Apply migration `0027` (indexed unique-permission detail) to UAT, then raise `PERMISSION_SCAN_MAX_DETAILED` above 500 | P6.15 |
| ~~N10~~ | Addendum D decisions D1–D5: **decided 12 December 2026 (addendum E)**; built as P6.17 | P6.16, P6.17 |
| N11 | Approach approved in principle 13 December. **Confirm the proposed identities and disposable workspaces** (including whether John Smith may be used), then approve each test | P6.18 |
| N12 | Ownership & Recovery: defaults decided 13 December (configurable); **O5 still to confirm** (security contact or deputy as one of the two approvers, or told with a right to object); O6–O7 later | P6.18 |
| N13 | Lifecycle delivery gates G1–G11, starting with G1 (Phase 2 scope) | P6.18 |
| — | Confirm Nithish's role, scope and origin (read only) | P6.5, checklist 18.7 |

### P6.14 Still open

- **No signed-in UAT timings.** The figures in P6.2 are local. Section 18 of the checklist gives the steps.
- **The administrator's uncached Home, metrics and counters** remain about 2–3 s at 10,000 to 15,000 workspaces.
  This needs the Phase 2 migration.
- **FA-TrudoProject-INT was not read live.** Checklist 18.11 to 18.13 cover it in UAT.
- **Not changed:**
  - native Teams and SharePoint controls, under the intended separated ownership model (enforcement OFF);
  - production;
  - Microsoft 365;
  - migrations;
  - replicas.

### P6.15 AD groups and scalable Unique Permissions (addendum C)

This builds on the existing displays rather than replacing them. It adds no new permission engine.
- The Unique Permissions panel keeps its tree, its side sheet and its group view. Both themes now share one
  implementation.
- No ownership, membership, sharing or permission was changed anywhere, and technical ownership enforcement stays OFF.
- Production was not touched.
- Nothing was applied to the UAT database.

**What changed.**

- **Unique Permissions (Manage Workspaces, both themes)**:
  - **Compact figures:** unique items; libraries, folders and files; items where people were added or removed
    or access changed; groups, guests and Everyone.
  - **Completeness and age:** the last successful scan, how long ago it was, and whether the results are
    Complete, Partial, Scanning or Last scan failed. A failed rescan now **keeps the last complete results** and
    their date instead of emptying the panel.
  - **Search and filters**, paged on the server, 50 at a time with Previous and Next:
    - a search over names, paths, people and groups;
    - item type, kind of change, and who has access (people, security groups, Microsoft 365 groups, SharePoint
      groups, guests, Everyone).
  - **A Folders view and a List view.**
    - The tree shows only unique items and the folders leading to them.
    - It is read **one level at a time, when a node is opened**, with "Show more" past 200 nodes. Nothing below
      a closed node is read, and the initial load reads only the libraries.
  - **The same side sheet** for an item, read when it is selected.
  - **Export to Excel**, a separate button from **Scan again**. It builds the workbook from the stored results.
    It starts no scan and reads nothing from Microsoft 365. Its sheets:
    - Summary, with the scan date, completeness and classification;
    - Unique permissions;
    - Removed from parent;
    - Site permissions;
    - Groups;
    - Group members, from stored group snapshots, marked "Not resolved yet" where none exists.

    Each export is recorded in the audit log.
- **AD / Entra security groups (shared group view, everywhere it appears):**
  - Every security group in a site, library, folder or file grant, in a SharePoint group and in the access
    review **opens in place**, as before.
  - Its members can be **searched and paged on the server** (100 at a time), as can "everyone, through nested
    groups". The search box appears from 15 members.
  - The group's **owners are shown separately from its members**, labelled "own the group; not members", using
    the existing owners component with its **Contact** action.
  - Nested groups still expand recursively, with Direct marked and circular references stopped. Unresolved,
    inaccessible and partial results say so.
  - **Business Owners gain no right to change a shared security group.** The existing refusal is unchanged and
    now covered by a test.
- **Group membership snapshots** are kept when a group is displayed, for reporting only: members, owners, time
  read, and whether the list was complete.
  - The same group is not read again for each export.
  - **Snapshots never decide access.** Opening a group always goes through the live check. A test asserts that a
    snapshot alone cannot open one.

**Performance design.**

| Requirement | How |
|---|---|
| Don't load everything at first | Overview (figures only), then libraries; each level, page or item on request |
| Indexed queries, server-side paging | New table `permission_scan_scopes` (migration **`0027`**): one row per unique item, indexed by path (`text_pattern_ops`) and by depth order; filters on stored principal kinds and change counts |
| Reuse what exists | The existing scanner (throttling, retry on 429/5xx with Retry-After, 4 at a time), the group service with its 30 s cache and in-flight de-duplication, and the existing guards (depth 10 on the server, 6 on screen, visited groups) |
| Reusable group snapshots | Stored in the existing generic record store; no migration |
| Exports from stored data | Read row by row from the index (or the scan record), built off the request thread |
| Show age and completeness | Overview returns `completeness`, `lastCompleteAt` and `ageSeconds` |

**Migration `0027` is not applied to UAT** (decision N9 below). Without it, the code uses the existing scan
record, exactly as today: all the new screens work, but the scanner keeps its present cap of 500 detailed items,
with the count still exact. With it:
- the scan record keeps a 500-item preview, plus every item that grants a guest, so Guest Access is unchanged;
- the full detail goes to the table;
- the cap can then be raised (`PERMISSION_SCAN_MAX_DETAILED`, up to 50,000).

**Measured locally, not in UAT.** These figures come from:
- synthetic data on local PostgreSQL 16 in Docker, migrated to `0027`;
- the service functions, called directly, best of three;
- a laptop.

| Unique items | 50,002 | 100,004 |
|---|---|---|
| Save after a scan (record and rows) | 3.4 s | 9.1 s |
| Overview (figures, completeness) | 247 ms | 331 ms |
| First page of 50 | 136 ms | 170 ms |
| Page at offset 40,000 | 267 ms | 170 ms |
| Filter: guests | 119 ms | 130 ms |
| Search "team 042 doc 0007" | 112 ms | 127 ms |
| Tree: libraries / one folder | 119 / 96 ms | 129 / 96 ms |
| One item | 94 ms | 101 ms |
| Excel export (from stored rows) | 6.2 s (2.7 MB) | 12.2 s (5.3 MB) |

- Two fixes came out of this measurement:
  - **Inventory calls read only the scan's header** when the detail is indexed. Before, each call decoded the
    whole record, preview included, at about 300–450 ms a call.
  - **The workbook's cell escaping is no longer per character in Python.** Its output is identical: checked
    against the existing helper on 50,000 random strings.
- The export of 100,000 items stays a synchronous download of several seconds. A background export would need
  new storage and was not built.

**Tests.** `test_permission_inventory.py`, 18 tests:
- the domain functions, over a synthetic inventory of 3 libraries × 40 folders × 25 files;
- a failed rescan keeps the last results;
- snapshots, including "never authorises" and "no edit right on a shared group";
- the routes;
- PostgreSQL parity between the index and the record.

The browser test is "unique permissions: figures, lazy tree, search and export", in both themes.

**Not verified.**
- **Nothing was run against the CloudAventa UAT workspaces with a signed-in user.** That needs a signed-in
  session, which an automated run does not have. Checklist section 19 gives the steps.
- The nested-group search and paging have been run only against the in-memory provider.
- **No separate "Excel reporting specification" was found in the repository.** The workbook layout above is
  ours; send the specification if there is one, and the export will be aligned to it.

**UAT deployment.** `deploy/uat/deploy-uat-image.sh 8e508db`, image only:
- API `--0000027` and web `--0000025`, both Healthy at 100% of traffic.
- `/health` is ok.
- The new routes return 401 without a sign-in.
- Settings, secrets and scale are unchanged; enforcement is OFF; the cap is 500. No migration was run.
- Rollback: `deploy/uat/deploy-uat-image.sh cf9de04`.

**Screenshots** (local, mock tenant, in `docs/reports/renspace-v1/`):

| View | Modern | Classic |
|---|---|---|
| Figures, completeness, filters and the tree | `part6c-unique-modern-1-overview.png` | `part6c-unique-classic-1-overview.png` |
| Filtered to security groups (paged list) | `part6c-unique-modern-2-filtered.png` | `part6c-unique-classic-2-filtered.png` |
| Side sheet, security group opened in place, owners apart | `part6c-unique-modern-3-sheet-group.png` | `part6c-unique-classic-3-sheet-group.png` |

**Tests (final tree).**

| Suite | Result |
|---|---|
| API, full (`pytest`) | **1434 passed, 36 skipped** |
| PostgreSQL only, in isolation (the four PostgreSQL files and `test_permission_inventory.py`), on `renorys_skiptest` at `0027` | **50 passed, 2 skipped** |
| Browser, full (`npx playwright test`) | **88 passed, 2 skipped, 0 failed** (13.9 min). `manage-workspace.spec.ts` was run again on the final API code: **8 passed** |
| Type check (`tsc --noEmit`) | Clean |
| Design check | The same 2 older findings in `restore-jobs.tsx`; nothing new |

- **One intermittent API test, older than this work:** `test_my_requests.py::test_notifications_follow_module_entitlements`.
  - It failed once, because a seeded certification was "due in 9 days" by the clock.
  - It also failed on `4665e6b`, and passed on the final run.
  - It was not changed.

### P6.16 Cloud Aventa's Full Control and break-glass (addendum D): investigation and proposal only

Full account: [../design/full-control-investigation-and-break-glass.md](../design/full-control-investigation-and-break-glass.md).
Nothing was changed: no code, no Microsoft 365 permission, no UAT or production setting.

- **Root cause.** Cloud Aventa is not a required account. Three mechanisms put it on workspaces, and a fourth
  mislabels it:
  - **The creator is always Primary Business Owner.** The Create flow pre-fills the signed-in person, which
    makes Cloud Aventa a Microsoft 365 group owner and an owners-group member on the workspaces it created.
  - **`SITE_COLLECTION_ADMINS`** (added 13 October at your request; UAT copies production's value) makes it a
    standing site collection administrator on every new site.
  - **`GOVERNANCE_ADMINS`** is Cloud Aventa in UAT, so it may sign off every review.
  - **The access panel** shows the resulting library `owner` entry as a revocable "Document library permission
    · Full control" row. Since `cf9de04` it reads Full control; before, it read Edit.
- **Evidence.**
  - The Entra audit log shows the RENORYS app ("Polaris Workspace API", app-only) adding Cloud Aventa as group
    owner and owners-group member at creation, for example `FA-TrudoProject-INT` at 19:48:50 on 5 December.
  - Cloud Aventa is in 56 of the 83 owners groups, following who created the workspace.
  - The UAT settings above.
- **Not verified live:** the SharePoint side (site collection administrators, role assignments, System
  Account), because SharePoint refused the available token and no new consent was requested. Also unavailable:
  audit history before 30 days, and the provisioning step details held in the databases.
- **Proposed:**
  - R1–R6: ask for the Primary owner explicitly; retire standing site collection admin; show administrators as
    administrators; enrolment stops deriving owners from Full Control; one review-eligibility rule; no account
    hardcoded in deployment.
  - An Ownership & Recovery break-glass design: designated recovery accounts, two approvers, time-bound app-only
    grants per platform, automatic removal, full audit.

### P6.17 Ownership and governance corrections (addendum E: D1–D5 approved)

Specification: addendum E, saved verbatim. Design: [../design/ownership-and-recovery.md](../design/ownership-and-recovery.md).
Test preparation: [../design/uat-live-ownership-tests.md](../design/uat-live-ownership-tests.md).

**What was built (development and UAT code; no existing permission or ownership changed):**

| # | Correction | What changed |
|---|---|---|
| R1 | Explicit owners at creation | The Create flow (both themes) no longer pre-fills the signed-in person as Primary Business Owner. It asks for the primary, then the secondary, and never offers the same person twice. "Awaiting approval from …" names the real approver |
| R2 | `SITE_COLLECTION_ADMINS` retired in UAT | `deploy-uat.sh` no longer copies production's value; it sets it empty. The setting is marked deprecated. It was removed from the UAT API (revision `--0000028`); provisioning is proven by test to work without it. Existing site collection administrator assignments are untouched (R7 not approved) |
| R3 | Site administrators shown as such | A library-root "owner" user row is now "Site collection administrator" when SharePoint lists the person as one (read-only `GET web/siteusers?$filter=IsSiteAdmin eq true`, app-only, existing permission), otherwise "Owner of the document library (Full Control)". Neither is revocable from the panel. System Account is no longer listed. A new "Site administrators" section explains it is technical administration, not business ownership |
| R4 | Explicit owners at enrolment | Approving an enrolment needs a chosen primary and secondary Business Owner (both start empty; must be different people). Microsoft 365 owners are only suggestions; site collection administrators are never suggested |
| R5 | Administrators: oversight, not tasks | A governance administrator sees every review and certification (marked oversight) but signs off or certifies only where they are a Business Owner or reviewer, or when a review was escalated to them. Badges, Home, My Work and dashboard pending actions count only their own tasks |
| R6 | No hardcoded administrator | `deploy-uat.sh` requires `RENORYS_UAT_ADMIN`; Cloud Aventa stays UAT's administrator (D5) |
| — | Redundant group headings | Inside the group view, "Microsoft 365 group owners/members" is no longer a heading to expand: the people are listed directly with a "Via Microsoft 365 group owners/members" badge. AD group owners, members and nested group inspection are unchanged |
| — | Policy Violations 22 versus 2 | The badge counted AI agent findings that the Policy Violations page (correctly) lists elsewhere. Badges and My Work now exclude them, so the badge equals the page |

**Already delivered, not repeated:** scalable library and folder navigation, and Excel reporting from stored scan
results (addendum C, `8e508db`, P6.15). The Unique Permissions interface and the performance work are unchanged.

**Designed, not built (D3):** Ownership & Recovery, with technical ownership requirements per platform,
protected technical ownership versus temporary recovery access, a two-approver process that can't deadlock (the
configuration is refused when recovery couldn't work; escalation, never auto-approval; the tenant route outside
RENORYS always remains), and one eligibility rule. Enforcement stays OFF. Open items O1–O3 need live tests;
O4–O7 need your decisions (N12).

**Prepared, not run (D4):** tests T1–T9 with proposed test identities, `UAT-R-TEST-` disposable workspaces,
permissions (none new) and rollback. **Each needs your approval** (N11). The direct SharePoint verification
now has a read-only path through RENORYS's own identity (the Access tab); it needs a signed-in UAT session, so
the per-site administrator lists remain **unverified** until then.

**Tests:**
- API: 1,448 passed, 36 skipped (new: `test_admin_oversight.py`, `test_site_admin_display.py`, R2 tests in `test_site_admins.py`, enrolment owners in `test_my_workspaces.py`).
- Browser: 89 passed, 2 skipped of 91. The full run had 7 failures and 3 not run: 5 timed out while the API
  suite shared the machine, and 2 were the Certifications test expecting the administrator to certify (changed
  by R5; updated, with a new test for the Business Owner). All 10 passed when rerun alone, with the rest of their files.
- `tsc` clean. Design check: 2 findings, both in `restore-jobs.tsx`, pre-existing and not touched.

**UAT changes:** `SITE_COLLECTION_ADMINS` removed from `ca-renorys-uat-api` (revision `--0000028`, image
unchanged at that point). Rollback: set it back with `az containerapp update --set-env-vars`.
- This version (`c47e939`) is deployed image-only:
  - API revision `--0000029` and web revision `--0000026`, both ready;
  - health 200, and requests without sign-in get 401.
- Rollback: `deploy-uat-image.sh 8e508db`.
- **Not yet checked by a signed-in user.** That is checklist section 20.

**Not done (not approved):** R7 clean-up; any change to existing permissions or ownership (Cloud Aventa's
existing assignments stay); technical ownership enforcement; migrations; replica settings; push or merge;
production. The security release blockers stand.

### P6.18 Next delivery decisions (13 December 2026): test proposal, recovery policy, delivery sequence

No code or tenant change. Read only: CloudAventa licences, service plans, users, group memberships and owned
objects (Graph, through the existing Azure CLI sign-in).

- **D4 live tests: identities and workspaces for your confirmation.** See
  [../design/uat-live-ownership-tests.md](../design/uat-live-ownership-tests.md), section 2.
  - **Licences:** only Cloud Aventa (Business Premium) and John Smith (Teams Exploratory) can open SharePoint or
    Teams, and there is no free seat. Signing in to RENORYS needs no Microsoft 365 licence.
  - **Proposed test users:** the unlicensed `renorys.test.*` users, which have no directory roles and own
    nothing. Cloud Aventa stays the administrator and is never chosen as an owner.
  - **John Smith is optional**, only for the licensed member view in T7 and T8. It needs your confirmation,
    because of the earlier instruction not to change his assignments.
  - **Disposable workspaces:** three new ones (`UAT-R-TEST-01` to `03`); you create the standalone site.
  - **Coverage:** everything else in T1–T9 can be tested in full without new licences.
- **D3 Ownership & Recovery: defaults recorded as configurable policy.** See
  [../design/ownership-and-recovery.md](../design/ownership-and-recovery.md), sections 7 and 8.
  - **Policy defaults:** two Business Owners; two recovery accounts recommended; 1 h escalation, which never
    approves; 4 h default and 24 h maximum duration; two independent approvers; the security contact or deputy
    involved; justification mandatory; removal automatic and verified; complete audit.
  - **Kept separate:** application automation, protected technical ownership and temporary recovery access.
  - **Alternative route:** a controlled, customer-owned route for when RENORYS can't run, with drift detection
    and reconciliation afterwards.
  - O5 is still to be confirmed.
- **N6:** minimum replicas stay at 0, and nothing was changed. The consequence is that monitoring, reminders and
  the automatic removal of recovery access can't rely on background loops while UAT is idle. A scheduled job is
  proposed as gate G4.
- **Delivery sequence:** see [../design/lifecycle-delivery-sequence.md](../design/lifecycle-delivery-sequence.md).
  - **Lifecycle track:** Phases 2 to 5 carry every agreed requirement: owner validity monitoring, remediation,
    renewal and recertification with the staged review and expandable groups, notifications, direct links and
    My Tasks, guests (bulk creation, sponsors, renewal, disable and re-enable), policies, locking and recovery,
    and administrator performance.
  - **Track O:** Ownership & Recovery runs alongside the lifecycle track and doesn't displace it.
  - **Gates:** G0 to G11, each with its dependencies. Phase 2 can start once G1 is approved.

### P6.19 Simplified Members view (13 December 2026)

Requested with three UAT screenshots of FA-TrudoProject-INT showing the same people listed up to four times
(Business Owners, Microsoft 365 group owners, Members, Site administrators, then again inside the SharePoint
groups).

| Requirement | What the Access tab now does (both themes) |
|---|---|
| 1. Business Owners once, at the top | Unchanged list of Primary and Secondary, from the RENORYS record. The "site collection administrator" wording beside a Business Owner is gone |
| 2. No separate Microsoft 365 Owners, Members, Site administrators sections | Removed, with the Technical owners section. Those people appear inside the SharePoint group their claim sits in ("Via Microsoft 365 group owners/members"), with the existing Revoke menu there, so revoking a member still works |
| 3. SharePoint groups kept, collapsed, at their actual level | Owners, Members, Visitors and custom groups, collapsed; Full control / Edit / Read as read |
| 4. Expanding shows users, AD groups and Microsoft 365 membership | Unchanged group tree |
| 5. AD groups open the Owners and Members tabs, nested too | An AD group (security or dynamic), inside a SharePoint group or given directly, opens the existing group dialog with its tabs at its real path; nested groups open the same way |
| 6. Administrative access only for administrators, enforced in the backend | `GET /workspaces/{id}/access` no longer returns site collection administrators, to anyone. A library owner whose administrator status couldn't be read is left out too. Administrators see site collection administrators in Administration → Ownership reconciliation (`GET /workspaces/{id}/ownership` returns them only to callers with `workspace.inventory.manage`). SharePoint's System Account is no longer listed in a group's members |
| 7. Administrative accounts explicitly added stay visible where added | Only the site-administrator rows are removed; the same account as a Microsoft 365 owner or member, in a SharePoint group, or as a direct library grant is still shown there |
| 8. Add people or groups and Unique Permissions | Unchanged |
| AD group membership changes | Only the group's Entra owners may add or remove (the service decides; the dialog shows read-only otherwise and names who manages it). Dynamic, synced and mail-enabled groups are always read-only. **Tightened:** a group whose name starts with `sg-<workspace>-` was editable by any Business Owner through RENORYS's application permission; that exception is removed. Nested groups follow the same rule |

Not changed: Microsoft 365 permissions, approval workflows, revocation rules, the Ownership card above the list
(it still names the Business Owners in its summary of the ownership model).

Tests: API 1452 passed, 36 skipped (new `test_members_view.py`; two existing tests updated for the System Account
listing and the removed `sg-` exception). Browser: 92 passed, 2 skipped (94), both themes.

UAT: `a1b4eae` deployed image-only (API `--0000030`, web `--0000027`); rollback `deploy-uat-image.sh c47e939`.
Signed-in UAT screenshots: pending (checklist section 21).

### P6.20 Outstanding UAT fixes, Phase 1 (19 December 2026)

From "RENORYS – Outstanding UAT Fixes and Next Development Requirements". Phase 1 only; Phases 2 to 4 (guest
renewal, workspace renewal, AI governance) not started.

| Item | Finding | Status |
|---|---|---|
| 2a. "Smith" doesn't find John Smith | In Entra his surname field holds "John" and his first name is empty, so the `startswith` search never saw "Smith". The pickers now also run Graph `$search` (any word of the name, mail or sign-in name; the `ConsistencyLevel: eventual` header, no new permission), merged after the prefix matches | **Fixed**; UAT check 22.1 |
| 2b. Adding John Smith to Visitors stuck on "Loading members…" | UAT logs: the add (`POST …/groups/sitegroup:4/members`) returned 201 on 13 December. The dialog's cached group expired after 60 seconds and was then treated as "not loaded", with nothing reloading it. The dialog now keeps showing what it has while refreshing, and the Access tab's group tree reloads after a change | **Fixed**; whether the person is in the SharePoint group can't be read from here: **PO validation** 22.2–22.3 |
| 3a. My Tasks showed completed workspaces | Access Reviews opens on "Due"; reviewed workspaces move to "Reviewed". The counters were not refreshed after an action, so badges could lag | **Fixed** (counters and the RenSpace summary reload after any change); PO validation 22.8 |
| 3b. My Requests showed one request; completed should show under Completed | All modules were already listed; the page now has "Open" and "Completed" headings (done, rejected, cancelled, expired) | **Fixed**; 22.7 |
| 3c. Access Reviews 4 vs Manage Workspaces 6 | Different data: reviews cover workspaces under review management; Manage Workspaces lists every workspace the person owns (labelled since Part 4) | **No change (by design)** |
| 3d. "Ask for more information" overlap | Not reproduced at 375–1440 px in either theme (screenshots); an existing long-text layout test covers it | **PO validation** 22.10 with the case that overlapped |
| 4. Sharing link with no recipients under Unique Permissions | It is a real unique-permission entry: SharePoint stores each sharing link as a hidden group with its own permission on the item. It was labelled as a group. Now a "Sharing link" kind with its type ("Specific people", "People in your organisation…", "Anyone…") and, for specific-people links, "no recipients added" or the count; "not an assignment to a person or group"; a "Sharing links" filter; never removable from RENORYS | **Fixed** (labels after a rescan); 22.6. Nothing removed |
| 5. Simplified Access view, checklist 21.1–21.8 | Validated locally in both themes; Ownership card no longer repeats the Business Owners' names; a person both direct and via the Microsoft 365 group is one row marked "Direct" too | **Fixed**; PO validation (sections 21 and 22.4, 22.9) |
| 6. AD groups | Open the Owners/Members tabs (nested too, loaded on demand); now show their permission level; editable only by Entra owners, dynamic always read-only; no `sg-` exception | **Fixed**; 22.5, 21.4–21.6 |
| 7. Business Owners not automatically M365/SharePoint owners; admin access only for administrators; System Account hidden | Business Owners are recorded in RENORYS only (enforcement OFF); site collection administrators returned only to administrators (server side); System Account not listed | **Done** (P6.19); turning enforcement on needs separate approval |
| 8. Scope preserved | No tenant-wide discovery; 10–15k scale; four My Workspaces tabs; filters; navigation; approval chain (another Business Owner → delegated approver → administrator exception with justification, no self-approval) | **Unchanged**; covered by the existing regression tests |

Tests: API 1457 passed, 36 skipped (new `test_directory_search.py`, `SharingLinkTests`); browser 92 passed, 2
skipped (94), both themes; "Ask for more information" checked at 375, 768 and 1440 px in both themes (no overlap).

UAT: `bc26ce6` deployed image-only (API `--0000031`, web `--0000028`); rollback `deploy-uat-image.sh a1b4eae`.
Signed-in UAT checks: pending (checklist section 22).

Still outstanding from earlier parts (unchanged): signed-in UAT checks for sections 17 to 22; migrations 0026
and 0027 not applied to UAT; R7, T1 to T9 and O5 awaiting approval; administrator counters 1.7–2.1 s at 10k
workspaces.

### P6.21 Renewal plan (19 December 2026)

[renewal-implementation-plan.md](../design/renewal-implementation-plan.md) holds the combined plan for Workspace
Renewal and Recertification and Guest User Creation and Renewal. Decisions P1 to P9 are open. Nothing is built.
UAT stays on `bc26ce6` while the product owner validates Phase 1.

### P6.22 Guest users and renewals, built in UAT (19 December 2026)

Built in the agreed order: Guest User Creation, Guest User Management, Guest User Renewal, then Workspace Renewal
and Recertification. Guest renewal (an external identity) and workspace renewal (a SharePoint site or Team) are
separate processes with separate records, tasks and policies. They share the step layout, the sponsor and
owner pickers, the notices, the policy screen and one renewals table in My Tasks. The plan is in
[renewal-implementation-plan.md](../design/renewal-implementation-plan.md).

**Audit before this work.** Implemented: adding a guest who already exists in the directory to a workspace (a
governed `guest-add` change with one sponsor and an expiry), lapsing those additions, and the administrator
Guest Access list. Partly implemented: workspace certification (a periodic sign-off without notices, grace or
a guided renewal). Missing: guest creation and invitation, multi-guest requests, Primary and Secondary sponsors,
a creation approval, a guest inventory, guest renewal, per-classification renewal policies.

**Reference screenshots, by process** (15 images, used as functional references only; the AvePoint screens were
not copied):

| Process | Screens | Used for |
|---|---|---|
| Guest User Creation and Registration | New request menu with "create guest users"; multi-guest invitation, step 2, with the add-guest panel (names, email, required Primary and Secondary contacts, "save and copy") | Multi-guest request form, shared or per-guest sponsors, paste and CSV |
| Guest User Management and Renewal | Sponsor's renewal e-mail; guest renewal overview (sponsor duties, contacts, manager, last sign-in, invitation accepted, remind later, remove guest, "not responsible", start); contact renewal (two screens); access renewal (workspaces, contacts, submit) | Guest inventory and the four-step guest renewal |
| Workspace Renewal and Recertification | Overdue renewal e-mail (warns of locking); team renewal overview (owners, members, external users, activity); details pane (phase, assignees, sensitivity, contacts, storage, classification); contact renewal with an invalid contact; contact search; membership renewal (internal or external, last sign-in); data classification step | The six-step workspace renewal |
| Shared | My Tasks with mixed renewal types, profiles per classification, status and due date; the e-mail notices; step progress | One renewals table, notices, the step layout, the policy screen |

**Where the written requirements override the screenshots.** Locking keeps every permission, and locking or
removing access is not approved: overdue renewals are recorded and escalated only. Last sign-in is shown as
"Unavailable" (AuditLog.Read.All is not held). AD group membership is reviewed in the existing access view.
Invitations are not sent (User.Invite.All is not held; the policy switch is off).

| Area | What was built |
|---|---|
| Guest creation | Up to 200 guests a request; shared Primary and Secondary sponsors or different ones per guest; paste and CSV; checks as you type (blocked domains, existing guests, duplicates, sponsor rules); justification; approval by the Primary sponsor, then the delegate stage, then the administrator exception with a 20-character justification; an approver can leave out individual guests; cancel and reject; My Requests and Approvals cards. With invitations off, approved guests read "Approved: invitation not sent" |
| Guest management | Guest Users page: sponsors see their guests, administrators see all; status filter, search, details (sponsors, invitation, renewal, workspaces); change sponsors; administrators bring in existing directory guests |
| Guest renewal | Four steps (overview, sponsors, access, confirm), progress saved; remind me later; "not responsible" and "ask for removal" with a reason; first notice, reminders and escalation by the Guests policy |
| Workspace renewal | Six steps (overview, Business Owners, membership and permissions, external users, classification, confirm), reusing the access review's scope and outcomes; completing it signs off the access review and sets the next due date; values RENORYS can't read show "Unavailable" |
| Policies | Governance Settings → Lifecycle policies: period, first-notice lead time, notice count and interval, overdue interval and grace for INT, CONF, SCONF, EXT and Guests; guest settings (second sponsor, approval mode, invitations switch, domains, escalation); validation and a timeline preview; versioned with a reason |
| Scheduler | One throttled lifecycle pass (default every 15 minutes) inside the existing background loop; notices deduplicated |

No migration (the records store holds everything), no new consent or permission, no production change, no
change to sharing settings or to the existing Cloud Aventa assignments. The sidebar is unchanged: Guest Users is
reached from the Workspaces home, Guest Access and the renewal tasks (a sidebar entry is proposed, not added).

Tests: `test_guest_lifecycle.py` (19, including a synthetic estate of 12,000 workspaces and 5,000 guests: one
lifecycle pass in about 0.5 s); `guest-lifecycle.spec.ts` (three journeys in each theme). Full suites: API 1476 passed, 36 skipped;
browser 98 passed, 2 skipped.

UAT: `5e03c58` deployed image-only (API `--0000032`, web `--0000029`); rollback `deploy-uat-image.sh bc26ce6`.
Signed-in UAT checks: pending (checklist section 23).

Not covered: sending invitations; disabling or deleting guests; locking workspaces; last sign-in; the scheduler
runs only while UAT is awake at minimum replicas 0 (gate G4); keep or remove decisions in the membership step are not saved if the
renewal is left and resumed later; guest-to-workspace links come from RENORYS workspace membership only.

### P6.23 Corrections: sponsors, simple renewal, owner validity, oversight (19 December 2026)

The product owner's corrections to P6.22, applied in UAT. Where this section differs from P6.22, this section is
the current statement.

| Area | Correction | What was built |
|---|---|---|
| Guest creation | Requester proposed as Primary sponsor; both sponsors mandatory; the requester may be one of them; no delegated approvers; no guest review through dynamic groups | The form proposes the signed-in person as Primary sponsor (changeable); a Secondary sponsor is always required (the policy switch is retired); one "Sponsor approval" stage decided by the sponsors other than the requester, with an administrator exception only when there is no other sponsor. Nothing reads dynamic group membership for guests |
| Workspace renewal | One simple page; invalid people highlighted; invalid direct Members and Visitors removed; valid ones kept or removed; invalid Business Owners replaced first; no review stages or save-and-resume | One page with the Business Owners and their validity, then Owners, Members and Visitors from the existing Members view (SharePoint groups expanded; the System Account hidden, as in the Members view), then the classification. Invalid rows read "Removed at renewal"; Complete is unavailable while a Business Owner is invalid, the minimum number of owners is not met or the classification is not decided. Completion removes the chosen and the invalid people through the existing access and group services and signs off the access review |
| Business Owner validity | Continuous, independent of renewal | A daily check (`OWNER_CHECK_HOURS`, default 24) in the lifecycle pass. One owner invalid: the valid owner is notified and gets an "Owner replacement" task. Both invalid: Service Administrators are notified, the workspace reads "No valid Business Owners" and is locked (reason "owners"); content and permissions are kept. Access is restored when a valid owner is recorded and no renewal requirement is outstanding. RENORYS never makes a Business Owner a SharePoint or Microsoft 365 group owner from these flows |
| Service Administrator portal | Administration → Workspace Renewal & Ownership | Built on the existing inventory and governance components (no second inventory). Every governed workspace with name and URL, type and division, label and classification, external sharing, Primary and Secondary Business Owners, owner validity, last and next renewal, renewal status, invalid user count and lock status and reasons. Counters and filters: upcoming, overdue, invalid owners, no valid owners, locked. Actions with a reason, audited: check owners now, escalate, replace an invalid owner (record-only), lock, unlock |
| Guest disabling | Disable and re-enable | Administrators (and the guest policy's deadline action) disable a guest; re-enabling is refused while the renewal is overdue. Through Microsoft Graph only when the Enforcement switch is on and the permission is held |
| Policies | Configurable deadline action | Each workspace schedule: record, or lock (NoAccess or ReadOnly); Guests: record or disable. A new Enforcement section with two switches, both off |

**Enforcement.** Locking uses the SharePoint site lock state (NoAccess or ReadOnly), which keeps content and
permissions; it is unproven in this tenant (gate G7). Disabling uses `accountEnabled` in Microsoft Graph, which
needs User.EnableDisableAccount.All (not held; gate G6). Both switches are off: a lock or disablement is recorded
as "pending" and escalated, and nothing changes in Microsoft 365.

**Owner replacements.** Replacements made from the renewal page or the oversight page are recorded in RENORYS
only. The existing ownership change flow (Manage Workspaces) still grants native ownership under UAT's native
ownership model; whether it should also become record-only is a decision for the product owner.

No migration, no new consent or permission, no production change, no change to the existing Cloud Aventa
assignments. The new Administration entry was requested; the Guest Users sidebar entry is still proposed, not added.

Tests: `test_guest_lifecycle.py` (sponsors, guest disable and re-enable, owner validity and lock, single-page
renewal, the synthetic 12,000-workspace estate including the owner check); `guest-lifecycle.spec.ts` (four
journeys in each theme, including the oversight page). Full suites: API 1486 passed, 36 skipped;
browser 100 passed, 2 skipped.

UAT: `d8c7983` deployed image-only (API `--0000033`, web `--0000030`); rollback
`deploy-uat-image.sh 5e03c58`. Signed-in UAT checks: pending (checklist section 24).

### P6.24 Guest Users in the navigation (19 December 2026)

Guest Users is now in the sidebar in both themes, under SharePoint & Teams Governance, directly above Guest
Access; nothing else in the navigation moved. Direct UAT address: https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io/?view=guest-users.

- **Page.** A prominent **Create Guest Users** button opens the request form (one guest or many: add rows,
  paste lines). The inventory shows sponsors, invitation, a new **Account** column (Enabled, Disabled, Disable
  pending, Disabling failed, No account yet) and renewal. Guest Access is unchanged and still manages the
  workspace access of existing guests.
- **RBAC and licensing.** Guest Users, the guest renewal and the workspace renewal now belong to the Workspaces
  service in the entitlement map, so someone without the service doesn't see the entry and can't open the page;
  the API already requires `workspace.view` for every guest route and `workspace.inventory.manage` for
  bringing in, disabling and re-enabling guests. Every Workspaces user sees Guest Users (they may sponsor
  guests); sponsors see their guests and administrators see all. Guest Access stays administrators only.

UAT: `fba1b2a` deployed image-only (API `--0000034`, web `--0000031`); rollback `deploy-uat-image.sh d8c7983`.

### P6.25 Guest Users access with licence enforcement OFF and ON (19 December 2026)

**Finding.** With licence enforcement OFF, the sidebar offered every Administration page (Templates, Policies,
Workspace Registration, Ownership Reconciliation, Workspace Renewal & Ownership, Access Governance, AI &
Platform) to everyone. The API still refused non-administrators (403), so nothing could be done there, but the
entries and pages were shown. **Fix:** those pages are now offered only to a platform administrator, a module
administrator, or someone holding the permission the API requires (`workspace.inventory.manage` for the
Workspaces pages), whether enforcement is on or off; a direct link reads "For administrators only".
Licence enforcement now decides only which services a person has.

**Tested** (`guest-users-access.spec.ts`, both themes, local):

| Enforcement | Person | Sidebar | Server |
|---|---|---|---|
| OFF | Administrator | Guest Users directly above Guest Access; Workspace Renewal & Ownership | Oversight 200 |
| OFF | Workspaces user, not an administrator | Guest Users; no Guest Access, no Administration page; direct link: "For administrators only" | Oversight, directory guests, disable, enable and policy change 403; "all guests" returns only their own |
| ON | Administrator | As OFF | As OFF |
| ON | Workspaces only (not an administrator) | Guest Users; no Guest Access, no Administration page | As the OFF row above; `/guests` 200 |
| ON | Migration only (no Workspaces) | No Guest Users, no Guest Access; direct link: "Not part of your RENORYS services" | Guest routes and guest request 403 |

UAT's own enforcement setting was not changed.

### P6.26 Users & Access: one place for service access and administrative roles (19 December 2026)

**Already there, reused.** Administration → Users & Access is the single interface. Selecting a user, or
"Add user or group", opens the access panel: the **Service Administrator** switch (users only), one switch per
service, and for Workspaces a **Role**: User or **Administrator** (the built-in Workspaces User and Workspaces
Administrator roles). Specialist roles (Workspace Approver, Workspaces Reviewer, Auditor, RBAC Administrator
and the other services' roles) are assigned under Advanced → Identity & Roles, which is the same role
catalogue. No role is missing for this work; no new interface or role was added.

**Kept separate.** Service entitlement is the service switch; licence allocation is the seat it takes within
the purchased capacity (Licensing); RBAC is the role behind it (User or Administrator, or a specialist role).
Service Administrator is administration only: it carries no service.

**Why Cloud Aventa shows "Service Administrator" with "Services: None".** Its only role assignment is Service
Administrator, which has no service, so the list (built from role assignments) shows no service and
"Administration only". Separately, the account is named in UAT's deployment administrator setting
(`GOVERNANCE_ADMINS`), which makes it a **platform administrator**: every permission in every licensed
service, without an assignment. So it does have Guest Users (all guests, bring in, disable and re-enable),
Workspace Renewal & Ownership and lifecycle policies. The page didn't show that; it now reads "Platform
Administrator (deployment)" in the list and the panel, read only.

**Fixed: lifecycle policies were outside RBAC.** Saving a lifecycle policy was limited to the deployment's
administrator setting, so no one could be given it in Users & Access, and the section sat in Settings, which a
Workspaces Administrator isn't offered. Now saving needs `workspace.inventory.manage` tenant-wide (Workspaces
Administrator, or a platform administrator), and the section is also on Administration → Workspaces →
Policies. A Service Administrator or a division-scoped Workspaces Administrator sees it read only.

**Configuring UAT test users without code or database changes:** Users & Access → select the user (or Add
user or group) → Workspaces on → Role User or Administrator → Save; Service Administrator with its switch.
To test as an ordinary Workspaces Administrator, use an account that isn't named in the deployment setting:
Cloud Aventa always has everything.

**UAT for P6.25 to P6.29:** `dfa9cb9`, image-only deployment (API revision `--0000035`, web `--0000032`), 19 December 2026.

### P6.27 Guest Access lists only workspaces that have guests (19 December 2026)

Guest Access now lists only workspaces that currently contain guests or external users; workspaces without
any are left out, and paging and the total follow. The figures read **Workspaces with guests**, **Guests** and
**Not checked yet** (workspaces whose sharing hasn't been scanned). Owners still see only their own
workspaces; administrators see all. When nothing is listed, the page says whether the person owns no workspace
or none has guests, and points to **Request guest access** on the workspace (Manage Workspaces → the
workspace → Guest access), which is where a guest is first added.

### P6.28 Simpler navigation for normal Workspaces users; Taxonomy under Administration (19 December 2026)

- **Normal users** see My Workspaces, Create Workspace, Manage Workspaces (when they own one), Find & Request
  Access, My Tasks and Guest Users. Access Reviews, Certifications and Policy Violations are no longer in
  their sidebar.
- **My Tasks** is where their actions arrive, as before: Approvals, Access Reviews, and Renewals (workspace
  renewal and recertification, owner replacement, guest renewal). Nothing was added to it; it already covered
  these.
- **Overview pages** (Access Reviews, Certifications, Policy Violations) are shown to Service Administrators,
  Workspaces Administrators and Workspaces Reviewers. Their functions and history are unchanged. Under licence
  enforcement ON, a Service Administrator also needs the Workspaces service (Users & Access → Workspaces on).
- **Taxonomy** moved to Administration → Workspaces, after Policies, for Workspaces Administrators (or anyone
  given the taxonomy permission). Its API already refused everyone else.
- **Administration** appears only with an administrative role, whether licence enforcement is on or off; the
  API enforces the same.
- **Known limitation:** the overview pages show all workspaces only to the deployment's platform
  administrators; a Workspaces Administrator given the role in Users & Access sees only items for workspaces
  they own there. Raised as a question.

### P6.29 Archiving: what works and why it said "Coming soon" (19 December 2026)

| Function | Built | Tested | In UAT |
|---|---|---|---|
| Microsoft 365 site archive and reactivation | Yes (Microsoft Graph archive / unarchive) | Unit tests; live against the tenant, passed 3 October 2026 | Off: UAT doesn't enable Microsoft 365 Archive (pay-as-you-go) |
| Microsoft 365 file archive and reactivation | Yes | Unit tests; live against the tenant, passed 3 October 2026 | Off, as above |
| Azure Blob archive and rehydrate | Yes | Unit tests; live configuration check only (15 October 2026) | Available on the page; needs an approved storage account to run |

The "Coming soon" badge and "Preview" buttons appeared because UAT has Microsoft 365 Archive switched off, not
because anything was missing. They now read **Not enabled** and **View details**, and the forms say what turns
the feature on. Where it is enabled, the page opens the live forms as before. Licence (Archive service),
permissions and the switch itself are unchanged.

**Genuine gaps:**
- no live run of any of the three in UAT;
- the site restore tracking and its email are not proven live;
- Azure Blob:
  - rehydrated files lose their modified date, author and version history;
  - unique permissions aren't restored, so such files are held for an administrator;
  - integrity is checked by size only;
  - there is no automatic retry;
- the Archive settings tab and storage reporting are not built;
- there are no browser tests for archive actions.

### P6.30 Your guest request, and All Requests (19 December 2026)

**Your request in UAT.** It was recorded (submitted 20:12 UTC) and approved (20:21 UTC). The guest was
recorded in RENORYS, but no invitation was sent. Microsoft 365 can't accept an invitation from RENORYS,
because the RENORYS app registration hasn't been granted the **User.Invite.All** permission (checked in the
tenant). The guest policy's **Invitations** switch is also off by default. The guest record and the request
show the reason.

**To send real invitations in UAT, two things are needed:**
1. **User.Invite.All** granted, by admin consent, to the RENORYS app registration. This is a permission
   change in Microsoft 365. If production uses the same app registration, it applies there too. It needs
   your explicit approval and a Global or Privileged Role Administrator. Once it is granted, the guest can
   be invited from Guest Users → the guest → Invite, without a new request.
2. **The Invitations switch on**, in Administration → Workspaces → Policies → Lifecycle policies → Guests.
   This is a UAT data setting you can change yourself.

**Visibility, now:**
- A guest request is in My Tasks → My Requests from the moment it is submitted.
- If a guest couldn't be invited, it stays Open with the reason.
- Guest Users lists your own requests under "Your guest requests", whatever their status. Before, it showed
  only guests you sponsor, and only after approval.

**The app registration** is **Polaris Workspace API** (application ID `5247dfcc-4a4d-4a4d-ba13-c8e98e919487`).
UAT takes this ID from production, so the consent applies to production as well. The tenant's own settings
don't block guests: invitations are allowed from everyone, and inbound B2B collaboration is allowed.
**Guest creation is not functionally complete until a real Entra ID guest has been created and the
invitation delivered.** That hasn't happened yet.

**UAT:** `9d211e1`, image-only deployment (API revision `--0000036`, web `--0000033`), 19 December 2026.

**All Requests** (Administration, after Audit) is a central, read-only monitoring view for Service
Administrators, and for each service's administrators over their own service.
- **Coverage:** every request in the active services:
  - workspace creation and access;
  - ownership, guest access and permission changes;
  - guest creation and invitations, and guest renewal;
  - workspace renewal and recertification;
  - workspace registration;
  - environments;
  - migrations;
  - file archive, site reactivation and Azure Blob archive.
- **Columns:** reference, type, requester, target, submitted, status, current stage, pending approver and
  last updated. There are search, filters and a CSV export.
- **Opening a request** shows its approval decisions, execution, history and audit trail.
- **Read only:** it makes no decisions and copies no records. Approvals stay where they are made, under
  their own rules.
- **Not listed:**
  - site archiving, which happens immediately without a request (it is in Audit);
  - access review and certification campaigns, which stay on their pages.

## Part 5: final targeted UAT refinements (9 December 2026)

This section reports the "Workspaces V1: Final Targeted UAT Refinements" instruction (saved verbatim as Part 5
of the specification). It continues from UAT version `556f374`. It is a targeted correction, not new
development: the four-tab My Workspaces, its filters and access sources, the inventory architecture, the
synchronisation limits and SaaS Administration are unchanged. Where Part 5 changes something Part 4 says (the
module's name, the navigation, the My Requests tab), this section is the current statement.

**Commits (local, not pushed, not merged):** `7f0c77d` (code and tests), `5f72fb9` (browser test
expectations for the name), and the documentation commit that follows.
**UAT:** `5f72fb9`, image-only deployment. **Production:** not touched. **Technical ownership enforcement:** OFF.

### P5.1 Changes completed

| # | Instruction | What was done | Evidence |
|---|---|---|---|
| 1 | Restore "Workspaces" as the module name (§2) | Every customer-facing "RenSpace" now reads **Workspaces**: the sidebar group, the landing page, Administration (service and role names: Workspaces User, Workspaces Reviewer, Workspaces Administrator; Workspace Approver unchanged), licensing, messages from the API. Internal services, endpoints, routes, entities, tables, entitlement ids and permission identifiers are unchanged (module id `workspace`, `/api/v1/...` paths, `workspace.*` permissions). Built-in role names are defined in code, so no migration | `renspace.spec.ts` (no "RenSpace" in the sidebar or hero); `administration.spec.ts`; `test_user_access.py` |
| 2 | Staging navigation (§3) | Both themes: Home; **Workspaces** (My Workspaces, Create Workspace, Manage Workspaces, Find & Request Access, My Tasks); **SharePoint & Teams Governance** (Access Reviews, Certifications, Policy Violations, Guest Access, Taxonomy); **Operations** (Migrations, Archive & Restore); Environments; Agents; Administration; Training Materials. Each entry keeps the role, entitlement and service rule it had. A sub-heading moves to the first entry the person can see, and disappears with its section: someone with neither Migration nor Archive & Restore sees no "Operations" | `renspace.spec.ts` (order, headings, hidden Operations); `personalised-access.spec.ts` |
| 3 | Retain every icon (§3) | No icon changed. Compared entry by entry with `452b842`: every icon reference is the same in both themes, including Migration (`I.migration`) and Archive & Restore (the original Azure Storage artwork in Modern, `I.archive` in Classic). The only icon no longer in the sidebar is Approvals', because Approvals has been a tab of My Tasks since `556f374`. The sidebar itself was not redesigned | `git diff 452b842 7f0c77d` of both `nav-config.ts` files |
| 4 | My Tasks: three tabs, no nested tabs, each request once (§4) | My Tasks keeps exactly My Requests, Approvals, Access Reviews. **My Requests** is now one list read from `/me/requests` only. The nested tabs and the sections it used to repeat (approvals waiting for you, enrolment requests, workspace changes, failed requests) were removed: each of those was already a row of the same list. **Approvals** no longer lists a request the person raised themselves (they cannot decide it; it is in My Requests). Access Reviews unchanged | `my-requests.spec.ts` (one row, no tabs, seen once on Approvals by the approver); `renspace-refinement.spec.ts` |
| 5 | Opening a request (§4) | "Open" on a row shows the request: type, workspace, requester, submitted, status, who can decide or the role required, the approval stage, the next action and the history. The details are read only when opened, from the request's own record through the endpoint its own page uses (access request, workspace request with its approval stages, enrolment, ownership or guest change). The enrolment and change cards are the existing ones, with their existing buttons and checks. No new request or approval mechanism | `request-details.tsx`; `my-requests.spec.ts`; `renspace-refinement.spec.ts`; `renspace-governed-changes.spec.ts` |
| 6 | Four-tab My Workspaces, filters, access sources (§5) | Unchanged | `my-workspaces.spec.ts`; `renspace-refinement.spec.ts` |
| 7 | Create Workspace on another computer (§6) | Root cause and fix: P5.2 | P5.2 |
| 8 | Performance (§7) | P5.3 | P5.3 |
| 9 | Enrolment authority (§8) | Investigated and a route recommended; **nothing implemented**: P5.4 | P5.4 |

`?view=access-reviews` now opens the governance Access Reviews page (it is a governance entry again);
`?view=my-requests` and `?view=approvals` still open their My Tasks tab, so links in notifications keep working.

### P5.2 Create Workspace: root cause and fix

**What was measured.** The Create Workspace page was captured (`e2e/perf/create-capture.mjs`, not part of the
suite) for an ordinary user and an administrator, in Modern, in Classic and with **no theme saved**, at
1440 × 900, 1366 × 768 and 1229 × 614 at 125% zoom: 14 captures for each build. The page's code is unchanged
since `452b842`; every capture made the same 10 API calls and reached the start button in 0.25–0.5 s on production builds.

**Root cause.** The theme is a per-browser choice saved in local storage. A browser that has never chosen one
(another computer, a new browser profile, a cleared browser) got **Classic**, while the product owner works in
Modern. Classic has the long flat sidebar and a full-height dashed start box, so the same page looked long and
different. Signing out and in does not change it, because the choice belongs to the browser, not the account.
Nothing in the page, the data or the account differed.

**Fix.**
1. A browser with no saved choice now gets **Modern** (`components/ui-theme.tsx`, `app/layout.tsx`). A saved
   choice is kept, and the switch in the user menu is unchanged.
2. Classic's start box no longer stretches to the full height of the window (`create-workspace-page.tsx`).

| | Before (`556f374`) | After |
|---|---|---|
| No theme saved (another computer) | [before](renspace-v1/final-create-workspace-before-unset.png) Classic | [after](renspace-v1/final-create-workspace-after-unset.png) Modern |
| Classic chosen | [before](renspace-v1/final-create-workspace-before-classic.png) | [after](renspace-v1/final-create-workspace-after-classic.png) |
| Modern chosen, 125% zoom | [before](renspace-v1/final-create-workspace-before-modern-zoom125.png) | [after](renspace-v1/final-create-workspace-after-modern-zoom125.png) |

### P5.3 Performance

**How it was measured.** Production builds (`next build`, `next start`) of `556f374` and of this release
(`5f72fb9`), one after the other, against the same local API and the same local PostgreSQL database
(`e2e/perf/journeys.mjs`, not part of the suite). Each step is timed from the action to the moment the API has
been quiet for 400 ms. Three people (administrator, owner, ordinary user), one warm-up pass, then the median of
three passes. Earlier on 9 December the same journeys were run on `452b842` against `556f374`, with the same
result: no step was materially slower in `556f374`. Local caveat: every SQL statement is a round trip of about
0.1 s to the database container on this laptop, so the local figures are higher than a server beside its
database would see. Warm UAT request timings could not be measured: UAT requires sign-in and the API does not
log request durations.

**Warm, local, median of three (ms; API calls in brackets):**

| Step | Person | `556f374` | This release | Target |
|---|---|---|---|---|
| My Workspaces, opened directly | administrator / owner / user | 874 / 1432 / 1473 | 832 / 1412 / 1384 | < 2 000 ✔ |
| My Workspaces, from the sidebar | administrator / owner / user | 862 / 913 / 881 | 800 / 904 / 842 | < 2 000 ✔ |
| Tab switch | administrator / owner / user | 579 / 881 / 811 | 618 / 904 / 767 | < 500 ✘ |
| Search | administrator / owner / user | 854 / 1112 / 1087 | 926 / 1110 / 1049 | < 1 000: administrator ✔, owner and user ✘ (about 1.1 s) |
| Workspace details (`/me/workspaces/sites/{id}`, owner) | owner | — | 920–970 | < 1 000 ✔ (narrowly) |
| Sidebar counters (`/me/counters`) | owner, user | first call 1 290–1 340 | first call 1 250–1 850 | < 1 000: once cached (under 0.25 s in both) ✔; first call ✘ |
| Administrator's landing view, full load | administrator | 1 900 | 1 885 | < 2 000 ✔ (narrowly) |
| Home for an owner or user (`/me/home`) | owner / user | 2 588 / 2 626 | 2 562 / 2 552 | < 2 000 ✘ |
| My Tasks from the sidebar | administrator / owner / user | 693 (5) / 716 (5) / 760 (5) | 672 (1) / 680 (1) / 660 (1) | — |
| `?view=my-requests` | administrator / owner / user | 862 (11) / 841 (11) / 842 (11) | 816 (7) / 803 (7) / 800 (7) | — |
| `?view=approvals` | administrator / owner / user | 678 (16) / 663 (16) / 625 (16) | 582 (12) / 517 (12) / 387 (12) | — |
| Create Workspace, opened directly | administrator / owner / user | 382 / 352 / 367 | 367 / 334 / 321 | — |

**What changed, and what did not.** My Tasks now makes 1 call instead of 5 when opened, My Requests 7 instead
of 11, and Approvals 12 instead of 16. The time a person waits is set by the slowest call, so the wait is a
little shorter (Approvals) or about the same. The 14 Create Workspace captures of each build in P5.2 reached the start
button in 0.25–0.5 s in both builds. Nothing was cached more aggressively and no check was removed: security,
access accuracy and tenant isolation are as they were.

**Root cause of "slower than before".**
1. **My Tasks loaded twice (fixed).** It drew the My Requests tab, with its own five calls, before it knew
   whether the person had Approvals, then drew Approvals as well. The My Requests tab also fetched
   `/me/approvals` to repeat the approvals below the person's own requests. Both are gone.
2. **UAT goes to sleep (not a code regression; configuration not changed).** Over the last 7 days of UAT logs
   (Log Analytics, read only), both apps scaled to zero several times a day; the API was activated 15 times on
   8 December alone. The first visit after a quiet spell waits for the containers to start: the web app
   measured **23.5 s cold against 0.09 s warm**. Start-up probe failures (about 3 for each start) are the same in
   every revision since before `452b842`, so start-up itself did not get slower. This is the most likely
   reason the product owner saw slow pages after a deployment or a break. **Recommendation:** at least one
   replica for each UAT app (`minReplicas 1`). It costs a continuously running replica and needs your approval;
   it was not changed.
3. **Steps that miss their target in both releases:** `/me/home` (about 26 statements one after another, 2.4 s
   locally), the uncached sidebar counters (1.3 s or more), tab switch (0.6–0.9 s) and search for owners and users
   (about 1.1 s). Each list request takes 0.6–0.8 s locally because of the database round trips; at UAT's
   database distance it should be lower, but that has not been measured. Reducing `/me/home` to a few
   statements is a separate piece of work, not done here.

Measurements only; no improvement is claimed beyond the call counts and the figures in the table.

### P5.4 Enrolment authority: Nithish, platform administrators and the Service Administrator

**Who may approve an enrolment.** The decision needs `workspace.enrolment.approve` at a scope that covers the
workspace, and the requester is always excluded. It is held by:

| Holder | Scope | Notes |
|---|---|---|
| Platform administrators (`GOVERNANCE_ADMINS` setting) | Tenant | In UAT that setting has one entry, the Cloud Aventa administrator, who raised the pending request and is therefore excluded from it |
| Workspaces Administrator | Tenant or a division | Every Workspaces permission except the explicit-only ones |
| Workspace Approver | A division (for example IT) or one workspace | |
| A custom role with "Decide site enrolments" | Its scope | |
| **RENORYS Service Administrator** | — | **Not an approver.** The role manages RENORYS (services, licences, users and roles) and carries no Workspaces permission |

**Why Nithish is eligible.** Nithish is not in UAT's `GOVERNANCE_ADMINS` and not in `RENORYS_LICENSING_ADMINS`
(both are ordinary, non-secret UAT settings; they were read only to check whether Nithish is listed, and their values are not reproduced here). The only remaining way to hold the permission is an
RBAC assignment: Workspaces Administrator (tenant or the workspace's division), Workspace Approver (that
division or that workspace), or a custom role that includes it. Which one is recorded in the UAT database. It
was not read: reading it needs the database secret, and the instruction forbids retrieving secrets. To confirm:
**Administration → Users & Access → Nithish → Roles and scope.** That is the correct behaviour, not a defect:
whoever gave Nithish that role made Nithish an approver.

**Why the Service Administrator cannot enrol a workspace.** By design, administering RENORYS and governing
workspaces are separate duties. A Service Administrator can assign Workspaces roles to other people but cannot
assign one to themselves ("Ask another Service Administrator"), so a sole Service Administrator cannot make
themselves an approver. Where an organisation has a single Service Administrator who also raised the request,
nobody is eligible; the request says so and names the remedy (give a second person the Workspaces
Administrator or Workspace Approver role). Nothing is bypassed and no role is granted automatically.

**Recommendation (not implemented; needs product owner approval before any work).** An *administrative
enrolment* route, for the case where an administrator must bring a registered workspace under management
without a second approver:

1. A new explicit-only permission, for example `workspace.enrolment.direct`, not part of any built-in role.
2. A tenant setting, **off by default**, that a Service Administrator must turn on.
3. Only a person who already holds Workspaces Administrator for the workspace may use it; Service Administrator
   alone is never enough, and nobody can grant it to themselves.
4. The same mandatory governance details as an approval (division, sensitivity, personal data, external
   sharing) plus a mandatory business justification.
5. An audit event naming the actor, the justification and that the second-person check was not used, and a
   notification to the other Service Administrators and the workspace's owners.
6. Any pending request for the same workspace (including the person's own) is closed with a reference to the
   administrative enrolment, never approved by it.
7. Optionally, a "two people" policy that turns the route off whenever a second eligible approver exists.
8. No change to Microsoft 365 permissions, as with an ordinary approval.

Work if approved: an API endpoint and service method, the permission and setting, an action in Workspace
Registration, and tests. This is a change to the security model; it was not built.

The pending `NonRenSpaceTeams` request was not approved, changed or read. Nithish's and John Smith's
permissions were not changed.

### P5.5 Tests

| Suite | Result |
|---|---|
| API, full (`pytest`, final tree) | **1409 passed, 33 skipped.** The 33 are PostgreSQL-only tests, unchanged since Part 4 (they passed there against a throwaway PostgreSQL database; not re-run, since no query changed) |
| API, focused | `test_my_requests.py` 9 passed (adds: each item's `family`; the requester can read their access request; `?mine=true` enrolments); `test_user_access.py` 37 passed (Workspaces role names) |
| Browser, **full suite from start to finish** (86 tests, Modern and Classic, the outstanding Part 4 requirement) | **77 passed, 2 failed, 2 skipped, 5 did not run.** Both failures, and the 5 that did not run (the rest of the same serial Administration file), were tests still expecting the text "RenSpace". The expectations were changed to "Workspaces" (`5f72fb9`) and those two files run again: **8 passed.** Overall: **84 passed, 2 skipped** (the two opt-in tests explained in section 4 below). No product code changed after the full run |
| Browser, focused (during the work) | `renspace.spec.ts`, `renspace-refinement.spec.ts`, `my-requests.spec.ts`: 25 passed. New or changed checks: the order and headings of the navigation, Operations hidden without its services, no "RenSpace" in the sidebar or landing page, `?view=access-reviews` opens the governance page, My Requests has one row per request and no tabs, the details show every required fact and the history, the approver sees the request once on Approvals |
| Type check (`tsc --noEmit`) | Clean |
| Design check (`npm run check:design`) | The same 2 older findings in `components/shared/restore-jobs.tsx`; nothing new |

### P5.6 UAT deployment

Deployed with `deploy/uat/deploy-uat-image.sh 5f72fb9`, once (images only; no secret read, no setting changed,
no migration). ACR runs `db4q` and `db4r`, both Succeeded. The legacy `deploy-uat.sh` was not run, and no
rollback exercise was carried out.

| | Before | After |
|---|---|---|
| API image | `renorys-uat-api:556f374` (`--0000024`) | `renorys-uat-api:5f72fb9` (`ca-renorys-uat-api--0000025`) |
| Web image | `renorys-uat-web:556f374` (`--0000022`) | `renorys-uat-web:5f72fb9` (`ca-renorys-uat-web--0000023`) |

Verified afterwards: both apps Running on the new image; the new revisions Healthy with 100% of traffic (the
previous revisions kept, traffic 0). `/health` ok (storage postgres, database ready, sign-in required).
`/api/v1/me/workspaces`, `/api/v1/me/requests` and `/api/v1/me/approvals` answer 401 without sign-in. The web
answers 200 and serves the Modern default. The API's environment-setting **names** are unchanged (35, the same
fingerprint before and after) and so are its secret **names** (`azure-client-secret`, `database-url`,
`sharepoint-cert-pem`, `sharepoint-key-pem`). There is no `RENORYS_OWNERSHIP_MODEL` setting, so the ownership
model is the default `native` and **technical ownership enforcement is OFF**. Min replicas are still 0 on both
apps (not changed). No secret value was read.

**UAT URL:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io

### P5.7 Screenshots

In [renspace-v1/](renspace-v1/), from the local demo data:

| | Modern | Classic |
|---|---|---|
| Navigation (administrator) | [modern](renspace-v1/final-modern-navigation.png) | [classic](renspace-v1/final-classic-navigation.png) |
| My Tasks: My Requests | [modern](renspace-v1/final-modern-my-tasks-my-requests.png) | [classic](renspace-v1/final-classic-my-tasks-my-requests.png) |
| My Tasks: a request opened | [modern](renspace-v1/final-modern-request-details.png) | [classic](renspace-v1/final-classic-request-details.png) |
| My Tasks: Approvals | [modern](renspace-v1/final-modern-my-tasks-approvals.png) | [classic](renspace-v1/final-classic-my-tasks-approvals.png) |
| My Tasks: Access Reviews | [modern](renspace-v1/final-modern-my-tasks-access-reviews.png) | [classic](renspace-v1/final-classic-my-tasks-access-reviews.png) |

Create Workspace before and after: P5.2.

### P5.8 Limitations and what is still open

1. Nothing in this phase has been seen in UAT by a signed-in account; the retest list is P5.9.
2. UAT's API does not log request durations and cannot be called without sign-in, so warm UAT timings were not
   measured; local measurements stand in for them (P5.3).
3. UAT scales to zero when idle: the first visit after a quiet spell waits for the containers to start (P5.3).
   Keeping one replica warm is a configuration and cost decision, not made here.
4. `/me/home` and the uncached sidebar counters miss their targets, in this release and in `452b842` alike (P5.3).
5. The administrative enrolment route is a recommendation only (P5.4).
6. A browser that saved Classic keeps Classic; that is the person's choice.
7. Still open from Part 4: migration `0026` not applied to UAT; caches and throttles per API instance; site-level
   permission changes not within five minutes at 10,000+ workspaces without Refresh.

**Deferred (§12), not started:** RenSpace branding, white-labelling, platform-wide My Tasks, Multi-Geo,
multi-tenant organisations, and the other items listed in the instruction. **Separate blockers, each needing its
own approval:** live Microsoft 365 technical ownership validation; production RBAC remediation; credential
rotation; legacy deployment retirement; production release approval.

### P5.9 Short retest checklist

The full list is section 17 of the [acceptance checklist](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md). The short form:

1. The module reads **Workspaces** everywhere (sidebar, landing page, Administration). No "RenSpace".
2. The sidebar: Home; Workspaces (5 entries); SharePoint & Teams Governance; Operations; Environments; Agents; Administration; Training Materials. Icons as before.
3. As someone with neither Migration nor Archive & Restore: no Operations heading.
4. My Tasks: three tabs, no tabs inside My Requests, each request once.
5. Open a request: type, workspace, requester, submitted, status, who can decide, stage, next action, history.
6. As Cloud Aventa: `NonRenSpaceTeams` is in My Requests, not in Approvals.
7. Create Workspace in a new private window on another computer: Modern, compact.
8. My Workspaces, a tab switch, search and a details panel, timed once warm.
9. Both themes.

## Part 4: consolidated UAT findings and targeted refinement (8 December 2026)

This section reports the "Consolidated UAT Findings and Targeted Refinement" instruction (saved verbatim as
Part 4 of the specification). It is a refinement of the Part 3 baseline, not a new development cycle: nothing
accepted was rewritten, no second permission engine or inventory was added, and the sections below it are kept
as the record of the earlier phases. Where Part 4 changes something they say (the tab names, the navigation,
the governance labels), this section is the current statement.

**Commits (local, not pushed, not merged):** `58951e5` (API), `76f834b` (UI and the rest of the API),
`556f374` (tests and benchmark), and the documentation commit that follows.
**UAT:** `556f374`, image-only deployment. **Production:** not touched. **Technical ownership enforcement:** OFF.

### P4.1 UAT findings addressed

| # | Finding (instruction section) | What was done | Evidence |
|---|---|---|---|
| 1 | My Workspaces had seven tabs (§4) | Exactly four: All Workspaces, Owned by Me, Shared with Me, Favourites. A workspace is in Owned by Me or Shared with Me by the person's highest role, never both. Search, sorting, paging, export, Refresh and counters kept | `test_my_workspaces.py::test_the_four_tabs_partition_by_the_highest_role`; `my-workspaces.spec.ts`; `renspace-refinement.spec.ts` |
| 2 | Sites/Teams tabs and "Manage My Other Sites" (§4) | Replaced by filters: workspace type, governance, your role, division, sensitivity, needs attention. "Manage My Other Sites" is Owned by Me → Governance → Registered only. Earlier addresses and landing cards open the matching tab and filter | `renspace-refinement.spec.ts` ("the Registered only filter…"); `renspace.spec.ts` |
| 3 | A favourite must not expose a workspace after access is removed (§4) | Confirmed by design and now tested: Favourites is the person's stars joined to their current access. Once access is gone the row, its counter and its details (404) are gone; the star itself is kept | `test_my_workspaces.py::test_a_favourite_is_not_shown_once_access_is_gone` |
| 4 | Navigation too long (§5) | Four entries for everyone: My Workspaces, Create Workspace, Find & Request Access, My Tasks. My Tasks has the tabs My Requests, Approvals and Access Reviews (the last two only for people who hold that responsibility). The earlier addresses (`?view=my-requests`, `approvals`, `access-reviews`) open My Tasks on their tab. Each tab is the existing page, unchanged | `renspace.spec.ts`; `renspace-refinement.spec.ts`; `my-requests.spec.ts` |
| 5 | Guest access (§5) | In the workspace, for its owners (the same request, approval and expiry as before). The tenant-wide Guest Access page stays for administrators, under Governance. Role-controlled administrative navigation unchanged | `renspace-governed-changes.spec.ts`; `renspace.spec.ts` |
| 6 | Governance wording (§6) | "Managed", "Registered only", "Enrolment pending", each with a tooltip saying what it means. The row action follows the person's authority: View request, View, Review or Manage | `my-workspaces.spec.ts`; `manage-workspace.spec.ts` |
| 7 | "How do I have access?" (§7) | "Access via" on every row (Direct, the group's name, a Microsoft 365 group role, or "Multiple sources (n)"). The details list each way in: the chain from the person to the permission, whether it is nested, the effective role and the permission levels. One owner recorded twice is one line | `test_access_via_names_the_group_that_was_read`; `test_one_owner_keyed_twice_is_one_line_and_many_ways_are_counted`; screenshots below |
| 8 | SharePoint visitor shown as a Team member (§8) | Being in a Team is read from Microsoft 365 group membership only. "Open Teams" is offered to people in the Team; a person with site-only access gets "Open SharePoint" and a line saying they are not in the Team. A licence is never used as evidence of access | `test_my_workspaces.py` (team membership and team-link tests); `renspace-refinement.spec.ts` |
| 9 | Find & Request Access offered a request to people who already have access (§9) | Results say what access the person already has and how, and offer Open SharePoint, Open Teams (Team members) and Review or Manage instead of a request. Nothing is widened: the same search scope and information barriers | `test_access_requests.py::test_search_recognises_access_the_person_already_has`; `renspace-refinement.spec.ts` |
| 10 | "When was this checked?" (§10) | Three separate times beside Refresh: last refreshed by you, last inventory synchronisation, last membership check. Each workspace's details keep "Permissions last verified". Manual Refresh is unchanged | `test_the_three_times_are_separate`; `renspace-refinement.spec.ts` |
| 11 | Enrolment request with no approval action (§11) | Root cause found and fixed: P4.3 | `test_my_workspaces.py` (six enrolment tests); `renspace-refinement.spec.ts` |
| 12 | Access Governance counters did not match My Workspaces (§12) | The page now says it covers managed workspaces only. Scope not widened | `access-governance-page.tsx` |
| 13 | Access Reviews returned 36 MB (§13) | Paged on the server, 50 a page, searched and counted on the server: P4.6 | `test_my_requests.py` (paged reviews); benchmark below |

### P4.2 Functionality preserved

Not rewritten, and covered by the regression run in P4.7: workspace creation, registration by an administrator
(single and CSV), the permission resolution and its one inventory, direct, group and nested-group access,
access removal followed by Refresh, access requests and their approvals, Business Owner change requests,
guest requests, access reviews and their decisions, licence and service-entitlement enforcement and its audit,
Ownership Reconciliation, SaaS Administration, the RENORYS branding, colours and both themes. Service ON/OFF
configuration was not changed. No migration was added.

The inventory boundary is unchanged: a workspace is in the inventory only because it was created through
RenSpace or registered by an administrator. Enrolment is a change of state of a registered row, not a third
way in. There is still no tenant-wide discovery, no import, and no permission read of an unregistered
workspace (`test_normal_navigation_reads_nothing_from_the_tenant`, `test_an_unregistered_tenant_site_appears_nowhere`).

### P4.3 Enrolment approval: root cause, route and roles

**What was found.** The cause was not permissions and not the `NonRenSpaceTeams` request itself:

1. **The approval screen was never connected.** The API had "list enrolment requests" and "decide" endpoints,
   and nothing in the UI called them. A request could be raised and then seen by nobody.
2. **The requester is excluded by design** (no self-approval), so the person who raised it could not have
   decided it even with a screen. Cloud Aventa raised the UAT request, so Cloud Aventa is correctly not its approver.
3. **Approval did not finish the job.** The old decision left the workspace in "onboarding" for good; nothing
   ever made it Managed.

**The route now.**

| Step | Who | Where |
|---|---|---|
| Request | An owner of the registered workspace | The workspace's details → Request enrolment |
| Track | The requester | My Tasks → My Requests: stage, who can decide, what happens next. If the approver asks a question, the requester answers it here |
| Decide | An approver who is not the requester | My Tasks → Approvals: Approve, Reject (reason required) or Request information |
| Onboard | The approver, at approval | Division, sensitivity, personal data and external sharing are confirmed in the approval dialog. Anything mandatory that is missing is listed and blocks approval (two verified owners for Confidential and Strictly Confidential) |
| Result | The system | The workspace becomes **Managed** only when onboarding succeeds. Every step is audited |

**Who may approve** (permission `workspace.enrolment.approve`, resolved by the existing RBAC, never the
requester): a platform administrator; a RenSpace Administrator; a Workspace Approver whose scope (division or
workspace) covers this workspace. Not every administrator is an approver, and no role is granted
automatically. **If nobody is eligible**, the request says so, to the requester and to administrators, with
the remedy: a Service Administrator gives another person the RenSpace Administrator or Workspace Approver role
for the workspace's division under Administration → Users & Access.

**What approval does and does not do.** It creates the governance record from what was verified and
confirmed, and marks the row Managed. It changes **nothing** in Microsoft 365: no permissions, no external
sharing setting, no label, no retention, no ownership. Technical ownership enforcement stays OFF.

**The pending `NonRenSpaceTeams` request was not touched.** It was neither approved nor changed, and UAT data
was not read or edited to investigate it; the cause was established from the code and reproduced in tests.
After this deployment it should appear under My Tasks → My Requests for Cloud Aventa, and under My Tasks →
Approvals for an eligible approver who is not Cloud Aventa. **Not verified in UAT with a signed-in account.**
If Cloud Aventa is the only person holding an approving role in UAT, the request will show "nobody else is
authorised" with the remedy above: that is the control working, and it needs a second approver, not a bypass.

Limitation: a workspace that an administrator approved under the *old* flow (before this release) is still
"Enrolment pending" with no open request. It has no completion path in the UI; none is known to exist in UAT.

### P4.4 Teams access against SharePoint-only access

- In the Team: an owner or member of the Team's Microsoft 365 group, read from the group. Shown as
  "You are in the Team"; Open Teams and Open SharePoint are both offered.
- Site only: access through a SharePoint group or a direct grant on the Team's site (a Visitor, for example).
  Shown as site-only, with Open SharePoint and no Teams button. The Team link endpoint refuses such a person (403).
- The Team's link is read from Microsoft 365 when the button is pressed (`/teams/{id}`), not stored.
  **That read has not been run against the real tenant**; in tests it is the in-memory provider.
- The earlier UAT observation (a Team visible to someone not in it) is treated as a display matter, as
  instructed, not as a confirmed permission-engine defect. The resolution engine was not changed.

### P4.5 Synchronisation: design and measured freshness

Nothing was replaced. What exists, and what each time on the page means:

| What changed in Microsoft 365 | When RenSpace shows it | How |
|---|---|---|
| The person was added to or removed from a group (including a nested one) | Within 5 minutes, or at once on Refresh | The person's own memberships are read once (one paged `transitiveMemberOf`) and kept for 300 s per person. Refresh re-reads them, at most once every 20 s |
| A workspace's own permissions changed (a direct grant, a SharePoint group, a group given access) | At that workspace's next verification, or at once with "Verify now" in its details | A rotation re-verifies the 300 registered workspaces verified longest ago every 10 minutes |
| A workspace was created through RenSpace, or registered | At once | Written to the inventory by that action |
| RenSpace's own workspaces list | Daily | One listing a day of RenSpace's own workspaces; never the tenant |

**Achievable freshness, honestly.** Group membership changes: 5 minutes or better. Site-level permission
changes: the rotation covers 300 workspaces every 10 minutes, so **10,000 registered workspaces take about
5.6 hours for a full pass and 15,000 about 8.3 hours**. The five-minute target is therefore met for membership
changes and **not met** for site-level changes at this scale without Refresh or Verify now. There is no
Microsoft Graph change notification or delta query in use. Getting site-level changes to minutes needs one of
those, which is a design change and was not undertaken.

Two more limits. The membership cache and the Refresh throttle are per API instance (UAT runs at most one).
The UAT API scales to zero when idle, and the rotation only runs while it is awake, so after a quiet period
the "last inventory synchronisation" time can be old; it is shown, not hidden.

A list row is a cached view. It is never the authority for a sensitive action: managing a workspace, deciding
a request and opening a Team each re-check the caller's authority at the time, and management is refused when
a workspace's permissions could not be verified.

**Not measured:** the actual delay in UAT against the live tenant. The figures above are the configured
intervals and the arithmetic that follows from them.

### P4.6 Performance at 10,000 and 15,000 registered workspaces

**Method.** A throwaway local PostgreSQL database at schema head, synthetic data (two owners a workspace; one
person owns 1% and is a member of another 1%; a quarter are Teams), the real application in-process, the
scheduled sync disabled so it does not contend. `scripts/bench/renspace_pg_bench.py` with
`BENCH_SET=refinement`. The database was dropped afterwards. **In this environment every SQL round trip costs
about 0.1 s** (a local container on a laptop), so each time is close to the statement count times 0.1 s. The
statement and Microsoft 365 call counts carry over to a deployment; the times do not, and **no time was
measured in UAT**. The targets in the instruction are assessed against the local times, which is the harsher test.

*Owner of 1% (150 owned and 150 shared at 15,000), a running process. Cold is the first request for that page
and person; warm is the best of five repeats.*

| Journey | Target | 10,000 | 15,000 | SQL | Microsoft 365 calls | Payload | Met locally |
|---|---|---|---|---|---|---|---|
| My Workspaces, first load (All) | < 2 s | 0.85 s cold, 0.80 s warm | 0.87 s cold, 0.79 s warm | 9 | 0 | 41 KB | Yes |
| My Workspaces counters | — | 0.80 s cold, 0.67 s warm | 0.68 s, 0.67 s | 7 | First request for a person only: their own memberships. 0 after | 0.3 KB | — |
| Tab switch (Owned by Me, Shared with Me) | < 500 ms | 0.80 s, 0.79 s | 0.81 s, 0.76 s | 9 | 0 | 40 to 42 KB | **No** (see below) |
| Tab switch (Favourites, none starred) | < 500 ms | 0.60 s | 0.60 s | 6 | 0 | 66 B | **No** |
| Search by name | < 1 s | 0.62 s | 0.62 s | 6 | 0 | 66 B | Yes |
| Filter (Teams, Managed, owner) | < 1 s | 0.61 s | 0.62 s | 6 | 0 | 66 B | Yes |
| Access details, one workspace | < 1 s | 0.74 s | 0.74 s | 8 | 0 (stored grants; group names are resolved live only for group paths) | 1.2 KB | Yes |
| Find & Request Access search | — | 0.40 s | 0.41 s | 4 | 0 | 2.3 KB | — |
| My Tasks: My Requests | — | 1.0 s cold, 0.58 s warm | 0.97 s, 0.59 s | 6 warm | 0 warm | 21 B | — |
| My Tasks: enrolment approvals | — | 0.10 s | 0.10 s | 1 | 0 | 2 B | — |
| Access Reviews, one page | — | 0.44 s | 0.45 s | 5 | 0 | 23 to 31 KB | — |
| Landing figures | < 2 s | 1.6 s cold, 3 ms warm | 2.2 s cold, 5 ms warm | 16 to 21 cold, 0 warm | 0 to 1 cold | 1.5 KB | Cold at 15,000: **No**, by 0.2 s |
| Sidebar counters | < 1 s | 1.7 s cold, 3 ms warm | 1.3 s cold, 4 ms warm | 13 to 17 cold, 0 warm | 0 to 1 cold | 76 B | Cold: **No**. Warm: yes |

*Administrator (owns nothing; sees every workspace in the governance pages):*

| Journey | Target | 10,000 | 15,000 | SQL | Payload | Met locally |
|---|---|---|---|---|---|---|
| Administrative landing figures | < 2 s | 2.5 s cold, 2 ms warm | 5.5 s cold, 5 ms warm | 18 to 23 cold, 0 warm | 1.6 KB | **No** when cold. Yes for the 30 s it is cached |
| Sidebar counters | < 1 s | 2.3 to 3.7 s cold, 3 ms warm | 3.4 s cold, 4 ms warm | 13 to 27 cold, 0 warm | 84 B | **No** when cold |
| Access Reviews, one page of 50 | — | 0.95 s | 1.2 s | 5 | **30 KB** | — |
| Access Reviews, page 5; search | — | 0.88 s; 0.86 s | 1.05 s; 1.24 s | 5 | 30 KB; 6 KB | — |
| Access Reviews, the previous unpaged answer | — | 1.1 s | 1.8 s | 5 | **12.0 MB**; **18.1 MB** | — |

**Access Reviews payload.** The page the browser now loads is 30 KB at any estate size (50 rows), against
12 MB at 10,000, 18 MB at 15,000 and the 36 MB measured at 30,000. Search, the Due / Reviewed filter and the
counts are worked out on the server. The unpaged endpoint is kept for the callers that only count, and they
now ask for a slim answer. Honest limit: the server still reads every workspace in the caller's scope to
build a page, so an administrator's page time grows with the estate (0.95 s at 10,000, 1.2 s at 15,000). The
browser no longer pays for it; moving that filter into the database is the remaining step.

**Zero tenant discovery and zero site-by-site enumeration on sign-in: confirmed.** No list, tab, search,
filter, counter or landing request made a call to a Microsoft 365 provider, except the first request for a
person, which reads that person's own group memberships (one paged Graph call in a real tenant; the in-memory
stand-in used here counts as 13). No request enumerated sites.

**Concurrency: 20 people at once**, each making the same request (median, local):

| Request | 10,000 first / following | 15,000 first / following |
|---|---|---|
| My Workspaces counters | 5.7 s / 2.7 s | 4.6 s / 4.4 s |
| My Workspaces, All | 3.2 s / 2.2 s | 3.5 s / 4.3 s |
| Owned by Me | 3.1 s / 2.9 s | 4.0 s / 4.1 s |
| Access Reviews, one page | 1.4 s / 1.2 s | 2.9 s / 2.0 s |
| Sidebar counters | 5.9 s / 0.45 s | 7.9 s / 0.08 s |

These are queueing figures: the API holds at most 10 database connections, and here each statement takes
0.1 s, so 20 simultaneous requests of 6 to 9 statements wait on each other. They say the design is bound by
database round trips, not by the size of the estate (10,000 and 15,000 are alike). They do not predict UAT.

**What is not met, and why nothing more was changed.**

1. **Tab switch under 500 ms: not met locally** (0.6 to 0.8 s). It is 6 to 9 statements at 0.1 s each, not a
   scan: the time is the same at 10,000 and 15,000. With the database beside the API it should be well under
   the target, but that is an expectation, **not a measurement**.
2. **An administrator's first landing view and counters: not met when cold** (2.5 to 5.5 s), then served from
   the 30-second cache. This is the open finding from Part 3: the figures are still counted from every
   registered workspace. Database-side counting is the fix. It was not done here because it reaches into the
   landing and policy services, which is beyond a targeted refinement.
3. No distributed cache or queue was introduced: nothing measured calls for one.
4. Two readings in the first 10,000 run were spoiled when the laptop slept mid-run; those two were measured
   again and the second readings are the ones reported.

**Migration `0026`** (one index, "find a person's workspaces without reading every workspace") is still
**not applied to UAT**. The image-only deployment runs no migration and none was run. Purpose: owner lookups on
a large estate. Impact: one `CREATE INDEX` on `workspace_owners`; no data change. Backup: a database backup or
point-in-time restore point before applying. Rollback: `alembic downgrade 0025` drops the index. It needs your
separate approval. The release works without it. No new migration was added in this phase.

### P4.7 Tests

| Suite | Result |
|---|---|
| API (`pytest tests`) | **1409 passed, 33 skipped** (the 33 need PostgreSQL) |
| The 33, against a throwaway local PostgreSQL at schema head | **33 passed**, including the new store queries (four views, role filter, `access_many`, `due_sites`, `set_governance`) checked for the same answers as the in-memory store |
| Browser (Playwright, both themes), full suite of 84 | **76 passed, 6 failed, 2 skipped** (the two opt-in tests), on the code before the last three fixes. The six are explained below |
| Browser, after the fixes | Every spec that failed or touches the changed code was run again and **passes**: `find-access`, `my-requests`, `renspace-governed-changes`, `renspace`, `renspace-refinement` (now 10 tests), `my-workspaces`, `manage-workspace`, `workspace-registration`, `personalised-access`. **The whole suite (now 86 tests) was not run again from start to finish after the last fixes** |
| Type check | Clean |
| Design-system check | The same 2 older findings in `components/shared/restore-jobs.tsx` |

**The six failures, and what they found.** All six opened My Tasks straight after another person had made a
change. A recorded trace showed why: the page made about a dozen calls at once, two of them heavier than they
needed to be, and in this slow local database the list had not arrived within the test's 15 seconds. Later
tests then failed on the requests the earlier ones had left open. Three things were fixed (`556f374`):

1. My Tasks asked for the whole requests list a second time only to show a count. It now uses the figure the
   navigation has already loaded.
2. The enrolment list checked authority again for every decided request, and read other people's requests even
   on My Requests. Decided requests are no longer re-checked, My Requests reads only the person's own, and
   requests decided more than 30 days ago are left out (the page already hid them). Locally the approver's list
   went from 2.9 s to 0.5 s.
3. A small real defect in the workspace details: pressing the star before the details had finished loading
   acted on the list's older state, so a favourite could be set twice instead of cleared. The button now waits
   for the details. (The test that found it also had a loose button name, corrected.)

Targeted tests added or changed: enrolment (approver's view, self-approval refused, no eligible approver and
the remedy, missing onboarding details, approval to Managed with Microsoft 365 untouched, reject, request
information and answer); the four tabs and the role filter; access via, nested paths, duplicate owner, multiple
sources; Team membership against site-only access and the Team link; the three times; favourites after access
is removed; search recognising existing access; the own-requests-only enrolment list; paged Access Reviews; the
new `renspace-refinement.spec.ts` (five tests in each theme).

Covered by API tests and not in the browser: approving an enrolment through to Managed (the browser test
opens the approval dialog and then rejects, so the demo data is left as found). **Not covered by any
automated test:** anything against the live tenant.

No live Microsoft 365 permission or ownership was changed to produce any of this evidence.

### P4.8 UAT deployment

Deployed with `deploy/uat/deploy-uat-image.sh 556f374` (images only; no secret read, no setting
changed, no migration). The legacy `deploy-uat.sh` was not run. No rollback drill was repeated. The first attempt (8 December, about 23:48 UTC) built both images (ACR runs `db4n` API and `db4p` web, both Succeeded) and then lost its network connection (a DNS failure in the Azure CLI while polling, the laptop having slept) before updating the apps; nothing in UAT had changed. The state was checked (both runs Succeeded, both apps still on `452b842`) and the script run once more on 9 December: it found both images already built, built nothing, and updated the two apps. API `--0000023` to `--0000024`, web `--0000021` to `--0000022`.

| | Before | After |
|---|---|---|
| API image | `renorys-uat-api:452b842` (`--0000023`) | `renorys-uat-api:556f374` (`ca-renorys-uat-api--0000024`) |
| Web image | `renorys-uat-web:452b842` (`--0000021`) | `renorys-uat-web:556f374` (`ca-renorys-uat-web--0000022`) |

Verified afterwards: both apps Running on the new image, the new revisions Healthy with 100% of traffic (the previous revisions kept, inactive traffic 0); `/health` ok, storage postgres, database ready; `/api/v1/me/workspaces`, `/api/v1/inventory/enrolments?mine=true` and `/api/v1/governance/access-reviews/page` answer 401 without sign-in; the web answers 200; the API's environment-setting **names** are unchanged (fingerprint `be7398566378ef9c` before and after) and its secret **names** are unchanged (`azure-client-secret`, `database-url`, `sharepoint-cert-pem`, `sharepoint-key-pem`); no `RENORYS_OWNERSHIP_MODEL` setting, so the ownership model is the default `native` and technical ownership enforcement is OFF. No secret value was read.

**UAT URL:** https://ca-renorys-uat-web.delightfulstone-1994ed23.uksouth.azurecontainerapps.io

### P4.9 Screenshots

In [renspace-v1/](renspace-v1/), from the local demo data, Modern and Classic:

| | Modern | Classic |
|---|---|---|
| Four-tab My Workspaces | [modern](renspace-v1/refinement-modern-my-workspaces-four-tabs.png) | [classic](renspace-v1/refinement-classic-my-workspaces-four-tabs.png) |
| Simplified navigation | [modern](renspace-v1/refinement-modern-navigation.png) | [classic](renspace-v1/refinement-classic-navigation.png) |
| Shared with Me, "Access via" | [modern](renspace-v1/refinement-modern-shared-with-me-access-via.png) | [classic](renspace-v1/refinement-classic-shared-with-me-access-via.png) |
| Access-source details (nested group, site only) | [modern](renspace-v1/refinement-modern-access-source-details.png) | [classic](renspace-v1/refinement-classic-access-source-details.png) |
| A Team: two ways in, Open Teams | [modern](renspace-v1/refinement-modern-team-access-details.png) | [classic](renspace-v1/refinement-classic-team-access-details.png) |
| The three "last checked" times | [modern](renspace-v1/refinement-modern-last-checked-times.png) | [classic](renspace-v1/refinement-classic-last-checked-times.png) |
| Owned by Me, Registered only | [modern](renspace-v1/refinement-modern-owned-registered-only.png) | [classic](renspace-v1/refinement-classic-owned-registered-only.png) |
| My Tasks: My Requests | [modern](renspace-v1/refinement-modern-my-tasks-my-requests.png) | [classic](renspace-v1/refinement-classic-my-tasks-my-requests.png) |
| My Tasks: Approvals | [modern](renspace-v1/refinement-modern-my-tasks-approvals.png) | [classic](renspace-v1/refinement-classic-my-tasks-approvals.png) |
| My Tasks: Access Reviews | [modern](renspace-v1/refinement-modern-my-tasks-access-reviews.png) | [classic](renspace-v1/refinement-classic-my-tasks-access-reviews.png) |
| Find & Request Access: access already held | [modern](renspace-v1/refinement-modern-find-access-existing-access.png) | [classic](renspace-v1/refinement-classic-find-access-existing-access.png) |
| Enrolment: the requester's view | [modern](renspace-v1/refinement-modern-enrolment-requester.png) | [classic](renspace-v1/refinement-classic-enrolment-requester.png) |
| Enrolment: the approver's view | [modern](renspace-v1/refinement-modern-enrolment-approver.png) | [classic](renspace-v1/refinement-classic-enrolment-approver.png) |
| Enrolment: approval and onboarding dialog | [modern](renspace-v1/refinement-modern-enrolment-approve-dialog.png) | [classic](renspace-v1/refinement-classic-enrolment-approve-dialog.png) |

"Light and dark themes" in the instruction is read as the two themes the product has, Modern and Classic. The
application has no separate dark-mode switch; none was added or removed.

### P4.10 Limitations and what is still open

1. Nothing in this phase has been seen in UAT with a signed-in account. The retest list is P4.11.
2. The live "Open Teams" link and live group-name resolution have only run against the in-memory provider.
3. "Access via" names the group from the workspace's next verification onward. A workspace last verified
   before this release shows "Security group" in the list until it is verified again; its details resolve the
   name live (bounded to 4 seconds and 12 groups; a group beyond that keeps the stored description).
4. Site-level permission changes are not within five minutes at this scale without Refresh or Verify now (P4.5).
5. Tab switch and the administrator's cold landing view miss their targets locally (P4.6).
6. A workspace approved under the old enrolment flow has no completion path (P4.3).
7. Migration `0026` is not applied to UAT.
8. Caches and throttles are per API instance.

**Separate blockers, not undertaken in this phase, each needing its own approval:** live Microsoft 365
technical ownership validation; technical identity configuration; legacy deployment retirement and the shared
registry decision; production RBAC remediation; credential rotation; production release approval.

### P4.11 Short retest checklist

The full list is section 16 of the [acceptance checklist](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md). The short form:

1. My Workspaces shows four tabs; Owned by Me plus Shared with Me equals All Workspaces.
2. Owned by Me → Filter → Governance → Registered only shows what "Manage My Other Sites" showed.
3. A row's "Access via" names how you reach it; its details list each way in, once.
4. As a site Visitor of a Team's site: no "Open Teams", and it says you are not in the Team.
5. Find & Request Access for a workspace you already reach offers Open, not Request.
6. The sidebar has My Workspaces, Create Workspace, Find & Request Access, My Tasks. My Tasks has My Requests, Approvals, Access Reviews.
7. As Cloud Aventa: `NonRenSpaceTeams` is under My Tasks → My Requests with its stage and who can decide. No Approve button for you.
8. As an eligible approver who is not Cloud Aventa: it is under My Tasks → Approvals. Approve asks for division, sensitivity, personal data and external sharing; after approval the workspace is Managed and its Microsoft 365 permissions are unchanged.
9. Remove someone from a group in Microsoft 365, then Refresh as that person: the workspace leaves their list (or within 5 minutes without Refresh).
10. Access Reviews pages 50 at a time and loads quickly.
11. Both themes.

## Part 3: final closure and UAT acceptance preparation (8 December 2026)

This section reports the "Final Closure and UAT Acceptance Preparation" instruction. Sections 1 to 11 below
are the Part 2 report as delivered on 7 December and are kept as the record of that phase; where Part 3
changes something they say, it is corrected here. The instruction's last sentence arrived cut off ("Provide
one consolidated final report identifying only completed outstanding items, genuine"); this section is
written to what that sentence most plainly asks for: what was completed, and what is still open.

**Commits (local, not pushed, not merged):** `6ff0eb5`, `452b842`, and the documentation commit that follows.
**UAT:** `452b842`, image only.

### P3.1 Completed

| # | Instruction | What was done | Evidence |
|---|---|---|---|
| 1 | Technical ownership identity | The identity can be supplied by UPN or object ID. Ownership Reconciliation shows, for each configured identity, how it was supplied, whether the directory has it, and any problem. Enforcement is off everywhere. The proposed account was **not** looked up, created or configured | `tests/test_standalone_ownership.py`; `renspace-closure.spec.ts`; design document, "Technical ownership identity" |
| 2 | Single-owner workspaces | Approval precedence is: another eligible Business Owner; then a delegated Workspace Approver in scope; then an administrator **exception**. The exception needs `workspace.inventory.manage` at a scope that reaches the workspace, a justification of at least 20 characters, is never the requester or the person concerned, records the decision, and re-checks the minimum-owner rule when applied. Administrators are not approvers while an owner or delegate exists | `tests/test_workspace_changes.py` (45); `renspace-closure.spec.ts` |
| 3 | Standalone SharePoint sites | In V1. Model: the technical identity in the site's Owners group; Business Owners in the Members group; a Business Owner's direct Full Control removed. Site collection administrators are shown and never changed. Other privilege that undermines the separation is reported as an exception. Preview, controlled execution and rollback | `tests/test_standalone_ownership.py` (27), in-memory provider. **The SharePoint provider has never run against a tenant** |
| 4 | Teams channels | Deferred to V2 and recorded in the register. A Team's preview says that private and shared channels are not governed by reconciling the Team. No channel owner or member is changed | `tests/test_ownership.py`; register, "Deferred" |
| 5 | Security audit correction | Every refusal by the service-entitlement guard is audited: disabled service, missing entitlement, no licence seat, licence not valid, unauthorised service access. Recorded: actor, tenant, operation (method and route template), reason, time, correlation id. One event per person, operation and reason per 10 minutes, with a count of repeats. No URL, body, header or token is stored | `tests/test_denial_audit.py` (10); [../security/service-refusal-audit.md](../security/service-refusal-audit.md) |
| 6 | Performance | See P3.2 | Benchmark, P3.2 |
| 7 | UAT deployment security | Controlled retirement plan written (security document, section 7.4, steps P-0 to P-7). Rollback verified for the current release (section 7.6). No Azure identity, role, secret or setting was created or changed. The old script was not run | P3.4 |
| 8 | Live Microsoft 365 validation | Plan only: four scenarios (S1 to S4), the seven items to be shown to you before any change, and the permissions needed. **No live change was made** | Design document, "Validation plan" |
| 9 | Acceptance checklist | Rewritten: 15 sections, with the UAT URL, roles, exact steps and expected results. No step bypasses sign-in or MFA | [../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md) |

Section 5's row "Audit of denied operations — Partial" is superseded by row 5 above: **Verified (local)**.
Decisions D2 and D4 in section 9 are answered by rows 2, 3 and 4.

### P3.2 Performance at 30,000 registered workspaces, PostgreSQL

**Guest Access.** The limit is applied by PostgreSQL, not after loading. The database filters by the person's
scope and the search text, counts every match and returns one page (100 by default, 200 at most). The count is
of every match, so "Showing 1 to 100 of N" is exact. An owner's query can only return workspaces they own.
The previous release built every row and cut the list afterwards.

**Landing page.** Found by measuring: on the previous release the landing figures and the sidebar counters
**did not finish**, for an administrator or for anyone else. The cause was outside RenSpace: the AI-agent rule
context read each registered workspace's permission scan with its own query, on every page that counts policy
violations. That is fixed (one read; not built when there is no agent). Figures for someone who is not an
administrator are now worked out from their own workspaces. Landing figures and badge counts are cached for 30
seconds per tenant, person and exact permission set, and are dropped on any successful change through the API.
No page lists or scans the tenant.

**Method.** A throwaway local PostgreSQL database at schema head with 30,000 registered workspaces, the API
in-process, the scheduled tenant sync disabled so it does not contend. In this environment every SQL round
trip costs about 0.1 s, so time is close to the statement count times 0.1 s; a deployment with the database
alongside will be faster, in proportion. The database was dropped afterwards.

*Before and after, one cold request in a fresh process (so each figure includes about 1.2 s of first-request
start-up and 12 to 16 start-up statements):*

| Page | Person | Previous release (`1884aa6`) | This release (`452b842`) |
|---|---|---|---|
| Landing figures | Administrator | Not finished after 90 s (566 statements so far) | 7.1 s, 30 statements, 1.5 KB |
| Landing figures | Owner of 1% | Not finished after 90 s (499) | 3.7 s, 29 statements |
| Landing figures | Owns nothing | Not finished after 90 s (800) | 3.6 s, 29 statements |
| Sidebar counters | Administrator | Not finished after 90 s (588) | 5.0 s, 27 statements |
| Sidebar counters | Owner of 1% | Not finished after 90 s (782) | 2.5 s, 27 statements |
| Sidebar counters | Owns nothing | Not finished after 90 s (806) | 2.7 s, 26 statements |
| Guest Access, first page | Administrator | 4.3 s, 17 statements, 46 KB | 2.9 s, 21 statements, 46 KB |
| Guest Access, first page | Owner of 1% | 5.1 s, 16 statements | 2.3 s, 20 statements |
| Ownership Reconciliation list | Administrator | 3.8 s, 15 statements, 13.6 KB | 1.4 s, 16 statements, 14.5 KB |

An earlier, unbounded run of the previous release was stopped after 20 minutes without the first page
returning; it was issuing about one statement per registered workspace.

*This release, in a running process (cold: first request for that page and person; warm: best of five repeats):*

| Page | Person | Cold | Warm | Payload |
|---|---|---|---|---|
| Landing figures | Administrator | 8.4 s, 31 statements | 6 ms, 0 statements (cached) | 1.5 KB |
| Landing figures | Owner of 1% | 2.2 s, 20 | 4 ms, 0 | 1.5 KB |
| Landing figures | Owns nothing | 2.4 s, 20 | 4 ms, 0 | 0.3 KB |
| Sidebar counters | Administrator | 6.0 s, 14 | 4 ms, 0 | 70 B |
| Sidebar counters | Owner of 1% | 1.3 s, 13 | 4 ms, 0 | 64 B |
| Guest Access, first page | Administrator | 0.95 s, 9 | 0.94 s, 9 (not cached) | 46 KB |
| Guest Access, first page | Owner of 1% | 0.87 s, 9 | 0.81 s, 9 | 46 KB |
| Guest Access, page 5 | Administrator | 0.89 s, 9 | 0.91 s, 9 | 46 KB |
| Guest Access, search | Administrator | 0.89 s, 9 | 0.88 s, 9 | 4.7 KB |
| Guest Access | Owns nothing | 0.11 s, 1 | 0.10 s, 1 | 0.1 KB |
| Access Reviews | Administrator | 5.1 s, 6 | 4.6 s, 5 | **36 MB** |
| Access Reviews | Owner of 1% | 0.66 s, 7 | 0.48 s, 5 | 388 KB |
| My Workspaces | Owner of 1% | 3.2 s, 8 | 3.2 s, 8 | 36 KB |
| Approvals (ownership changes) | Anyone | 0.1 to 0.3 s, 1 | 0.1 s, 1 | 12 B |

The running-process figures for the Ownership Reconciliation list (3.3 s cold, 2.9 s warm, 2 statements) were
taken **before** that list was moved to database paging. After the change only the fresh-process figure above
(1.4 s including start-up) was taken; the running-process figure was not re-measured.

**Open performance findings (not fixed, not hidden):**

1. **An administrator's first view after a restart or a change is slow at this scale** (5 to 8 s here): the
   figures are still worked out from every registered workspace. The cache hides it for 30 seconds at a time.
   Database-side counting is the fix; it was not done in this phase.
2. **The administrator's Access Reviews list returns every workspace in one answer (36 MB at 30,000).** The page
   is older than this phase and was not redesigned. It needs the same paging Guest Access now has.
3. **My Workspaces for an owner of 300 workspaces takes 3.2 s.** Not investigated in this phase.
4. **The cache and the audit throttle are per API instance.** With two instances a person can see figures up to
   30 seconds old after a change made through the other instance, and a refusal can be recorded once per instance.
5. **Migration `0026` (one index) is not applied to UAT.** The image-only deployment runs no migration. The
   release works without it; owner lookups on a large estate are slower without it. Applying it is a schema
   change to the UAT database and was left for your go-ahead.

### P3.3 Tests

| Suite | Result |
|---|---|
| API (`pytest`) | **1397 passed, 33 skipped** (the skipped need PostgreSQL) |
| The 33 skipped, against a throwaway local PostgreSQL at migration `0026` | **33 passed** |
| Browser (Playwright, both themes) | **76 tests: 74 passed, 2 skipped** (the same two opt-in tests as in section 4) |
| Type check | Clean |
| Design-system check | The same 2 older findings in `components/shared/restore-jobs.tsx` |

Regression testing found two defects in this phase's own work, both fixed before the commit: the new
technical-identities route was missing from the permission map (it would have answered 403 with enforcement
on), and the administrator's list search failed on PostgreSQL after the paging change.

### P3.4 UAT deployment and rollback

| | |
|---|---|
| Mechanism | `deploy/uat/deploy-uat-image.sh` (image only). The old script was not run |
| Version | `452b842`; revisions `ca-renorys-uat-api--0000023`, `ca-renorys-uat-web--0000021` |
| Health | `status: ok`, `storage: postgres`, `databaseReady: true`, `authMode: required` |
| Without a token | 401, including the new routes |
| Settings and secrets | Names unchanged before and after. No value was read. No ownership setting is set |
| Rollback, current release | `452b842` → `4c3cff3` → `452b842`, each about 2 to 5 minutes, healthy after each (security document, section 7.6) |
| Not applied | Migration `0026` |

The first attempt to deploy built both images and then failed on a DNS error on this machine before either
app was changed; it was run again and completed.

### P3.5 Still outstanding

| | What | Waiting on |
|---|---|---|
| O1 | Signed-in UAT acceptance (the checklist) | You: it needs your sign-in and MFA |
| O2 | Live Microsoft 365 ownership validation (S1 to S4), including the first real run of the standalone-site provider | You: the technical ownership identity (verified to exist, with no administrator role) and the approved test workspaces. Before each change you will be shown the seven items the instruction lists |
| O3 | Retirement steps P-1 to P-3 and P-6 for the old UAT script | Your go-ahead (P-2: registry scope; P-3: a database role on the shared server) |
| O4 | Steps P-4 and P-7 (production RBAC; production credential rotation) | **Separate, explicit approval.** Production release blockers |
| O5 | Migration `0026` on the UAT database | Your go-ahead |
| O6 | Performance findings 1 to 4 in P3.2 | A decision on whether they are in V1 |
| O7 | Private and shared channel ownership | V2 |

**RenSpace V1 is not production-ready.** O1, O2 and O4 are each enough to prevent that.

### P3.6 Screenshots added

| | Modern | Classic |
|---|---|---|
| Administrator exception | ![](renspace-v1/modern-administrator-exception.png) | ![](renspace-v1/classic-administrator-exception.png) |
| Standalone site ownership and the technical identity check | ![](renspace-v1/modern-standalone-site-ownership.png) | ![](renspace-v1/classic-standalone-site-ownership.png) |

## 1. Summary

_Sections 1 to 11: Part 2, as delivered on 7 December (UAT `4c3cff3` at the time)._

Everything in the "Outstanding Implementation and UAT Acceptance" instruction that does not depend on
something only you can supply is built, tested and on UAT.

| | |
|---|---|
| Built since UAT `91d1072` | Navigation restored; RenSpace labels in Administration; ownership change requests; guest access requests and removal; access reviews that decide every kind of access; ownership preview, rollback and the administrator's reconciliation page; standalone-site assessment; restriction of the old UAT deployment script |
| Switched off, everywhere | Technical ownership enforcement. No workspace's Microsoft 365 owners were changed |
| Waiting on you | The UAT technical ownership identity and test workspaces (to run the Microsoft 365 validation plan); signed-in acceptance in UAT; four decisions (section 9) |
| Not verified | Anything that needs a signed-in UAT session or a live Microsoft 365 change. Each is marked below; none is described as verified |
| Still blocking production | The credential exposure of 7 December and its rotation; the new finding in section 7 |

## 2. What you can do in UAT now

1. **Change a Business Owner by request.** Manage Workspaces → a workspace → Access → "Request an ownership change". Another owner approves it under Approvals. Nothing changes before that.
2. **Ask for a guest to be given access,** or remove one, from Guest Access. Only for guests already in the directory, and only where the workspace's sharing policy allows it.
3. **Complete an access review** with a decision for each kind of access, and see what could not be reviewed and why.
4. **Preview an ownership reconciliation** under Administration → Ownership Reconciliation. It shows what would change and how it would be undone. It can't be run while the model is off.

The step-by-step acceptance script, with roles and expected results, is
[../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md](../RENSPACE-V1-ACCEPTANCE-CHECKLIST.md).

## 3. Traceability matrix

Statuses: **Verified** = Implemented and verified by automated tests (local) · **Not verified** = Implemented but not
verified in the way that matters for the requirement (usually live in UAT or against Microsoft 365) ·
**Partial** = Partially implemented · **Blocked** = Blocked by a genuine external dependency · **Not implemented**.

"UAT evidence" is what was observed on UAT without signing in. No signed-in UAT session was available to
this work, so every signed-in check is "Pending: checklist section N".

| § | Requirement | Status | Component | Automated test evidence | UAT evidence | Known limitation | Outstanding action |
|---|---|---|---|---|---|---|---|
| 1 | Status wording "Implemented — Pending UAT Acceptance"; nothing incomplete called production-ready | Verified (documents) | `FEATURE-COMPLETION-REGISTER.md`, specification header, this report | n/a | n/a | — | — |
| 2 | "RenSpace" in customer-facing service labels in Administration; identifiers, contracts and assignments unchanged | Verified | `lib/renspace.ts`; role and service display names | `administration.spec.ts`, `personalised-access.spec.ts`; API suite unchanged for ids | Pending: checklist 1.1, 1.5 | Display names only. Role ids are still `builtin:workspace-*` | Visual acceptance |
| 3 | Darker accessible text shades; brand palette for fills; both themes | Verified | `app/globals.css` | Contrast measured and recorded in the stylesheet; `renspace.spec.ts` | Pending: checklist 1.3 | — | Visual acceptance |
| 4a | Migration and Archive & Restore keep their previous place | Verified | `components/app-shell/nav-config.ts`, `components/classic/app-shell/nav-config.ts` | `personalised-access.spec.ts`; Classic compared with the baseline tag | Pending: checklist 2.2 | — | — |
| 4b | Sidebar screenshots for four kinds of person | Verified (local) | `e2e/tests/renspace-evidence.spec.ts` | Asserts what each person is and isn't offered, with enforcement on | Not captured on UAT (needs sign-in) | Local demo identities | Section 10 |
| 5a | Reviews cover direct, Microsoft 365 group, security group, nested group, unique permissions, guests, Business Owners, technical ownership exceptions | Verified | `review_scope_service.py`, `governance_service.py`, `access-reviews-page.tsx` | `test_review_scope.py`, `test_governance.py`, `renspace-governed-changes.spec.ts` | Pending: checklist 5 | Private and shared channel membership is not read, so not reviewed; the review says so | Decision D4 |
| 5b | Cycles 12 / 8 / 4 months, configurable | Verified | Existing settings | `test_governance.py`, `workspace-governance.spec.ts` | Pending: checklist 5.5 | — | — |
| 5c | Completion needs every mandatory decision; unsupported kinds not silently left out | Verified | `review_scope_service.check` | `test_review_scope.py`; browser test refuses an incomplete sign-off | Pending: checklist 5.2, 5.3 | — | — |
| 6a | Owner sees guests, access, status, sponsor, expiry; no tenant guest directory | Verified | `renspace_service.guests`, `guest-access-page.tsx` | `test_renspace.py`, `renspace.spec.ts` | Pending: checklist 6 | Guests come from the last permission scan; a workspace never scanned says so. Shared-channel external participants are not shown | — |
| 6b | Request new guest access; request removal; recertification | Verified (API) / Not verified (live) | `workspace_change_service.py` | `test_workspace_changes.py` (approve, domain rules, expiry lapse, removal) | Pending: checklist 7 | Existing directory guests only: no invitation. The approved path is tested at the API, not in the browser. Removal applies at once (it reduces access) | Live check in UAT |
| 6c | Never bypass Microsoft 365 policy; never enable sharing | Verified | `guest_rule`, `guest_block` | `test_workspace_changes.py` | Pending: checklist 7.3 | — | — |
| 7 | Business Owner is not a native owner; group-connected → Member; primary and secondary kept; last owner protected; audited | Verified (in-memory) / Not verified (Microsoft 365) | `domain/ownership.py`, `access_service.py` | `test_ownership.py`, `test_workspace_changes.py` | UAT runs the native model: nothing to observe | **Enforcement is off.** Against Microsoft Graph it is unproven | Blocked on D1 |
| 8 | Owner changes by request and approval; no self-approval; nothing applied early; My Requests and Approvals; administrator exception only by policy | Verified (API and browser) / Not verified (live) | `workspace_change_service.py`, `workspace-changes.tsx` | `test_workspace_changes.py` (34), `renspace-governed-changes.spec.ts` | Pending: checklist 4 | A workspace with one owner and no delegated approver can't change its owner | Decision D2 |
| 9a | No global enforcement; no hard-coded accounts; no passwords stored | Verified | `config.py` (identities only) | `test_ownership.py` | UAT setting names read: none of the ownership settings is set | — | — |
| 9b | Microsoft 365 validation plan | Blocked | `design/renspace-ownership.md` | n/a | Not run | Needs the UAT technical identity and test workspaces | D1 |
| 9c | Preview before changing native ownership; rollback; no production workspace touched | Verified (in-memory) / Not verified (Microsoft 365) | `ownership_service.preview`, `rollback` | `test_ownership.py` | Pending: checklist 8 | Reconcile and rollback have never run against Microsoft Graph | Blocked on D1 |
| 10 | Standalone sites assessed, not assumed equivalent; limitations documented | Partial | `ownership_service.standalone_assessment` | `test_ownership.py` | Pending: checklist 8 | Assessment only. Site collection administrators aren't read. RENORYS changes nothing on these sites | Decision D4 |
| 11 | Teams channels assessed (standard, private, shared); nothing destructive | Partial (assessment and documentation only) | `design/renspace-ownership.md` | n/a | n/a | Private and shared channel owners and members are not read or changed | Decision D4 |
| 12 | Administrator reconciliation without using the API | Verified (local) | `ownership-reconciliation-page.tsx` | `renspace-governed-changes.spec.ts` | Pending: checklist 8 | Run and Roll back are unavailable while the model is off | — |
| 13 | Registered-inventory architecture unchanged; suitable for about 30,000 sites | Verified (unchanged) / Partial (scale) | Inventory code | No inventory or store file changed since `552fac8` (`git diff`); section 6 | n/a | RenSpace pages were timed with 30,000 *registered* workspaces in memory only, not on Postgres | Section 6 |
| 14 | Security, licensing and audit validation | See section 5 | | | | Entitlement-guard refusals are not audited | Section 5 |
| 15 | Usable at narrow widths; nothing published in Teams | Verified (local) | Shared pages | `renspace-governed-changes.spec.ts` at 390 and 820 px, both themes | Pending: checklist 10 | Not tested inside the Teams client | — |
| 16a | Record the deploy-script finding in the security workstream | Verified (document) | `security/credential-rotation-procedure.md` §7 | n/a | n/a | — | — |
| 16b | Image-only UAT deployment preserved and validated; needs no production secret or resource | Verified | `deploy/uat/deploy-uat-image.sh` | Script reads only the registry, the environment's domain and two identifiers from UAT's own plain settings | Used for the drill and this release; setting names and secret names identical before and after | It shares the resource group with production, so the operator's Azure role still spans both | D3 (R-2) |
| 16c | Retire or restrict the obsolete mechanism | Partial: restricted, retirement proposed | `deploy/uat/deploy-uat.sh` guard | Guard checked by reading and a syntax check. **The script was not executed** | n/a | A guard, not an access control | D3 |
| 16d | Rollback restores the intended images and stays compatible | Verified on UAT | Image-only script | n/a | Drill: `91d1072` → `552fac8` → `91d1072`, about two minutes each way; `/health` ok each time; settings and secret names unchanged | Signed-in behaviour after rollback not checked | — |
| 17 | Explain every skipped test; don't call an untested control verified; authenticated UAT acceptance or exact manual steps | Verified (document) | Section 4; the checklist | n/a | No signed-in session: manual steps supplied instead. MFA was not bypassed | — | Your acceptance run |
| 18 | Documents updated; matrix; UAT deployment; screenshots in both themes | Verified | This report | n/a | Section 8 | Screenshots are from the local build with demo data | — |

## 4. Tests

| Suite | Result |
|---|---|
| API (`pytest`) | **1331 passed, 27 skipped** |
| The 27 skipped, run against a throwaway local Postgres | **27 passed** |
| Browser (Playwright, both themes) | **70 tests: 68 passed, 2 skipped (explained below)** |
| Type check | Clean |
| Design-system check | 2 findings, both in `components/shared/restore-jobs.tsx`, both older than RenSpace |

### The 27 skipped API tests

All 27 skip for one reason: they need a PostgreSQL database, and the default run uses the in-memory store.

| Tests | Count | What they cover | Security, ownership or entitlements? |
|---|---|---|---|
| `test_repositories.py` | 25 | The Postgres repositories: workspaces, requests and their approval stages, migrations, audit, bootstrap, the cross-instance record lock | **Partly.** Three matter for security: "only one caller moves a request out of approval" (no double decision), the audit trail tests, and the record lock across instances |
| `test_inventory_pg.py` | 1 | Postgres inventory gives the same answers as the in-memory one, including who can see which site | **Yes:** per-person visibility |
| `test_directory_pg.py` | 1 | Postgres directory index matches the in-memory one | Indirectly: identity lookups |

They were run locally against a throwaway database with the schema at head: all 27 passed. So these controls are
verified on local Postgres. They are **not** verified against the UAT database, and nothing was run against it.

### The 2 skipped browser tests

| Test | Why it skips | Security, ownership or entitlements? |
|---|---|---|
| `live-external-collaboration.spec.ts` | Opt-in only. It creates a real Microsoft 365 group, site and security groups that can't be deleted by the API | **Yes: external sharing and guest configuration against live Microsoft 365. Not verified in this phase** |
| `migration.spec.ts` "a migration started from the UI runs to completion" | Needs a real source and a migration engine | No. Not RenSpace |

`production.spec.ts` is excluded from local runs by configuration, and `renspace-evidence.spec.ts` (the screenshots) runs only when asked for.

## 5. Security, licensing and audit validation

| Control | How it was checked | Status |
|---|---|---|
| Service entitlement | `test_entitlements.py`, `test_rbac.py`; browser test with enforcement on: API refuses unassigned services with 403, navigation hides them | Verified (local). UAT: checklist 3, 9.1, 9.2 |
| Licence allocation (seats) | `test_licence_seats.py`, `test_rbac.py` (one seat per person, none left for the next) | Verified (local) |
| Time-limited roles | `test_rbac.py` (expired, future, suspended and pending grant nothing; an expired role releases its entitlement) | Verified (local). UAT: checklist 9.7 |
| Resource-level permissions | `test_workspace_changes.py`, `test_ownership.py` route tests, `test_api_authorisation.py` | Verified (local) |
| Tenant isolation | `test_auth.py` (token from another tenant refused), `test_entitlements.py` (licence for another tenant rejected), `test_service_admin.py` | Verified (local). Each deployment serves one tenant |
| Provider and customer administrator separation | `test_service_admin.py` | Verified (local); unchanged by RenSpace |
| Direct API authorisation | `test_auth_everywhere.py` (every route has an identity check), `test_api_authorisation.py`; UAT returns 401 without a token | Verified (local); unauthenticated refusal verified on UAT |
| Manual URL denial | `personalised-access.spec.ts` ("an unassigned module can't be opened directly"); `renspace-governed-changes.spec.ts` (owners are not offered Ownership Reconciliation) | Verified (local). UAT: checklist 3.3, 8.4 |
| Hidden means not found | `test_workspace_changes.py` (someone with no part in a request or workspace gets not-found), `test_ethical_wall.py` | Verified (local). UAT: checklist 9.3 |
| Notification visibility | `test_request_notifications.py`; new `test_only_the_people_who_can_decide_are_notified` | Verified (local) |
| Audit of successful operations | Change, decision, apply, removal, lapse, reconciliation steps: asserted in `test_workspace_changes.py`, `test_ownership.py` | Verified (local) |
| Audit of denied operations | Refused decisions, refused direct owner changes and the refused administrator exception are asserted | **Partial.** A refusal by the shared service-entitlement guard returns 403 and is **not** audited. Older than RenSpace; in a frozen area; not changed |
| No duplicate roles or entitlements | No role or entitlement was added: `git diff` of the role catalogue shows display names only | Verified |
| No credential or token exposure | No secret was read, printed or written in this phase. Command output was filtered | Verified for this phase |
| External sharing against live Microsoft 365 | — | **Not verified** (the live test is opt-in and was not run) |

## 6. Inventory architecture and scale

- **Unchanged.** No file under the inventory service, the store or the migrations changed since `552fac8`. RenSpace
  reads registered workspaces only; it never lists or scans the tenant.
- **Why 30,000 tenant sites don't reach RenSpace pages:** the tenant's sites live in the inventory tables, which
  were benchmarked at 30,000 sites earlier (development log). RenSpace pages work from the registered subset.
- **Measured, 30,000 registered workspaces, in-memory store, best of three:**

| Page | An owner of 1% | An administrator |
|---|---|---|
| RenSpace landing figures | 0.20 s | 1.55 s |
| Guest Access | 0.03 s | 0.34 s (was 0.44 s and a **13.5 MB** answer; now bounded to 100 with search, 45 KB) |
| Access Reviews | 0.09 s | 0.56 s |
| Ownership Reconciliation list | refused | 0.25 s (bounded to 50 with search) |

- **Limits of this measurement:** it is not Postgres, and it has no permission scans. The administrator's landing
  figures recompute over every registered workspace on each load; at 30,000 registered workspaces that should be
  cached or counted in the database before production. Not done; recorded as a follow-up.

## 7. Credential and UAT deployment workstream

- **Finding recorded** ([../security/credential-rotation-procedure.md](../security/credential-rotation-procedure.md), section 7):
  the original `deploy/uat/deploy-uat.sh` reads the production Function App's settings, secrets included, into
  the operator's shell and copies them into UAT. Severity high.
- **Restricted:** it now refuses to run unless explicitly approved for the run. It was not executed.
- **Proposed retirement** (section 7.4): UAT-only credentials, remove UAT deployers' right to read production
  settings, a Key Vault-based settings script, delete the old script, then rotate production. Each step needs your approval.
- **Image-only deployment** is the normal mechanism, was used for everything here, and reads no secret and no
  production resource.
- **Rollback drill on UAT:** `91d1072` → `552fac8` → `91d1072` with the image-only script. Both directions took
  about two minutes. `/health` was ok after each. Setting names and secret names were identical before and after.
  No migration separates the two versions, and RenSpace's new settings are optional, so the image swap is compatible.
- **Not done, by instruction:** no production credential rotated, no production configuration changed.

## 8. UAT deployment

| | |
|---|---|
| Mechanism | `deploy/uat/deploy-uat-image.sh` (image only) |
| Version | `4c3cff3` |
| Health | `status: ok`, `storage: postgres`, `databaseReady: true`, `graphConfigured: true`, `authMode: required` |
| Without a token | API returns 401 |
| Settings and secrets | Unchanged: same names before and after. None of the ownership settings is set |
| Rollback | `deploy/uat/deploy-uat-image.sh 91d1072` (or `552fac8`) |

## 9. Decisions needed from you

| # | Decision | Why it matters |
|---|---|---|
| D1 | The UAT technical ownership identity (a UPN or object id, never a password) and the test workspaces | Without them the ownership model can't be validated against Microsoft 365, and stays off |
| D2 | Single-owner workspaces with no delegated Workspace Approver: delegate approvers, or enable the audited administrator exception | Today such a workspace can't change its owner |
| D3 | Approve the retirement steps for the old UAT deployment script | It is restricted, not removed |
| D4 | Standalone sites and private or shared channel owners: bring them into the model, and when | Today they are assessed or documented, not managed |

## 10. Screenshots

Local build, demo data. Sidebars were taken with entitlement enforcement on.

### Sidebars

| Person | Modern | Classic |
|---|---|---|
| RenSpace-only user | ![](renspace-v1/sidebar-renspace-only-modern.png) | ![](renspace-v1/sidebar-renspace-only-classic.png) |
| Multi-service user (RenSpace, Migration, Archive & Restore) | ![](renspace-v1/sidebar-multi-service-modern.png) | ![](renspace-v1/sidebar-multi-service-classic.png) |
| RenSpace administrator | ![](renspace-v1/sidebar-renspace-administrator-modern.png) ![](renspace-v1/sidebar-renspace-administrator-modern-administration.png) | ![](renspace-v1/sidebar-renspace-administrator-classic.png) |
| Platform administrator | ![](renspace-v1/sidebar-platform-administrator-modern.png) ![](renspace-v1/sidebar-platform-administrator-modern-administration.png) | ![](renspace-v1/sidebar-platform-administrator-classic.png) |

Modern opens one group at a time, so administrators have a second picture with Administration open.

### Pages

| Page | Modern | Classic |
|---|---|---|
| RenSpace landing | ![](renspace-v1/modern-01-landing.png) | ![](renspace-v1/classic-01-landing.png) |
| My Workspaces | ![](renspace-v1/modern-02-my-workspaces.png) | ![](renspace-v1/classic-02-my-workspaces.png) |
| Create Workspace | ![](renspace-v1/modern-03-create-workspace.png) | ![](renspace-v1/classic-03-create-workspace.png) |
| Find & Request Access | ![](renspace-v1/modern-04-find-request-access.png) | ![](renspace-v1/classic-04-find-request-access.png) |
| My Requests | ![](renspace-v1/modern-05-my-requests.png) | ![](renspace-v1/classic-05-my-requests.png) |
| Approvals | ![](renspace-v1/modern-06-approvals.png) | ![](renspace-v1/classic-06-approvals.png) |
| Access Reviews | ![](renspace-v1/modern-07-access-reviews.png) | ![](renspace-v1/classic-07-access-reviews.png) |
| Guest Access | ![](renspace-v1/modern-08-guest-access.png) | ![](renspace-v1/classic-08-guest-access.png) |
| Ownership Reconciliation | ![](renspace-v1/modern-09-ownership-reconciliation.png) | ![](renspace-v1/classic-09-ownership-reconciliation.png) |
| Ownership on a workspace | ![](renspace-v1/modern-ownership.png) | ![](renspace-v1/classic-ownership.png) |
| Ownership change request | ![](renspace-v1/modern-ownership-change-request.png) | ![](renspace-v1/classic-ownership-change-request.png) |
| The request awaiting approval | ![](renspace-v1/modern-ownership-change-approval.png) | ![](renspace-v1/classic-ownership-change-approval.png) |
| Guest access request | ![](renspace-v1/modern-guest-access-request.png) | ![](renspace-v1/classic-guest-access-request.png) |
| Access review decisions | ![](renspace-v1/modern-access-review-decisions.png) | ![](renspace-v1/classic-access-review-decisions.png) |
| Guest request at 390 px | ![](renspace-v1/modern-guest-request-390.png) | ![](renspace-v1/classic-guest-request-390.png) |

## 11. What was not done

- No production change, no production deployment, no merge to the release branch, nothing pushed.
- Technical ownership enforcement was not enabled anywhere.
- No Microsoft 365 object was created or changed.
- No signed-in UAT check: sign-in and MFA were not bypassed.
- Nothing was published or pinned in Microsoft Teams.
- The old UAT deployment script was not run.
