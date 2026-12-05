# RENORYS production readiness: `feature/licensing-entitlements`

Prepared on 5 December 2026, during the unattended run. **Nothing here has been deployed to production.** Production still runs image `polaris-api-func:249c1d7…` on Function App `func-polapi-perrm346wmhua`. Both production domains returned 200 throughout the run.

The requirement-by-requirement status is in [`requirements-traceability.md`](requirements-traceability.md). Each decision and action is in [`../development-log.md`](../development-log.md).

## 1. What the release contains

- The branch is 33 commits ahead of `master`: Phases 5–7 (identity, roles, licensing, personalised Home, central site inventory), the UAT corrections, and the pre-release fixes of 4–5 December.
- **Schema:** two new migrations, `0023_site_inventory` and `0024_identity_directory`. Both add tables only. No existing table or column is changed.
- **API dependency:** FastAPI is capped below 0.142 (`d2549ba`), because 0.165 breaks every request. Production must build from this pinned set.

## 2. Database migration

**Rehearsal, done on an isolated restore. The production database was not touched.**
1. The 4 December production dump was restored with `pg_restore` 17 into a local throw-away database, `prod_rehearsal`. The only error was the harmless `transaction_timeout` setting.
2. `alembic upgrade head` went from `0022` to `0024`. Every existing table kept its row count; for example `app_records` 569, `audit_events` 8,057, `migration_jobs` 83, `provisioning_requests` 21. Eight new tables were created, all empty.
3. An API on the new code, with mock providers, read the restored data without errors: 16 live of 76 workspaces. The top owner's Owned by me, 16, equals Sites I Own 15 plus Teams I Own 1, which equals Home.
4. On an empty database, a downgrade to `0022` and a re-upgrade both work.

**For the production run:**
1. Take a fresh dump.
2. Run `alembic upgrade head` (additive, seconds).
3. Deploy the image.
4. Smoke test.

The new tables fill on first use:
- The inventory, from RENORYS's own workspaces (daily sync and targeted updates) and from sites an administrator registers in **Workspace Registration**. The tenant's sites are never listed.
- The directory, from **Refresh directory** on the Identity page, run by a deployment administrator.

## 3. Behaviour that changes on upgrade

Production has no RENORYS licence, RBAC or enforcement settings. The defaults were chosen so that upgrading keeps today's behaviour:

| Area | After upgrade, with no new settings | To change it |
|---|---|---|
| Licence mode | `development`: every module licensed, no signed licence | `RENORYS_LICENCE_MODE=commercial` plus the REN-IT signed licence. The public key goes in `TRUSTED_KEYS`. The production signing key must be generated and held by REN-IT, not here. |
| Entitlement enforcement | Off: everyone keeps each licensed module's user permissions, as in Phases 1–6 | Switched on by a licensing administrator on the Licensing page, after roles are assigned |
| Seats | Report only | Seat policy "enforce" on the Licensing page |
| Migrations | Owners run their own SharePoint migrations at once, as today | With enforcement on, a Requester's migration waits for a Migration Engineer (M2) |
| Blob Move | **Refused until `BLOB_ARCHIVE_ACCOUNTS` lists the approved storage accounts** (B5, fail closed). Production doesn't set it today, so administrators who could name any account can no longer do so. | Set `BLOB_ARCHIVE_ACCOUNTS` (and `BLOB_ARCHIVE_CONTAINER`) |
| Copilot pages | No invented notebooks or retention. Parts that can't be read yet are still labelled "Sample data". | — |
| Agents | No demo agents are seeded, and none are shown, in a tenant with Microsoft credentials (AI1) | — |
| DMS Workspace | Waits for owner and governance approval, as `GOVERNANCE_APPROVAL_TYPES` already lists it (W1) | Remove it from that setting if DMS shouldn't need approval |
| Workspace membership | Members see a note, not the full membership; owners, reviewers and administrators see it as before (W3) | — |

Added in the second brief (no new migration; all stored as JSON records):

| Area | After upgrade, with no new settings | To change it |
|---|---|---|
| Workspace names | A name, URL or alias already used by a workspace, an open request or a site in the inventory is refused on submission (409), not after approval | — |
| Access requests | New requests expire undecided after **30 days** (reminder 3 days before). Requests raised before the upgrade have no date and never expire | Settings → "Access requests expire after" (0 = never) |
| Certification | Renewals and new workspaces use sensitivity intervals: Internal 12, Confidential 8, Strictly Confidential and External Limited 4 months. Dates already set stay. Escalated reviews need an administrator to certify | Settings → certification intervals |
| Notifications | Owners and reviewers get a "certification due" and an "overdue" notification, once per date. On the first sync after upgrade, every overdue workspace's owners are told | — |
| Blob rehydrate | Files with their own permissions, or confidential files with unknown permissions, are held for an administrator | — |
| My Workspaces | One row of tabs over the central inventory, All Workspaces first; a Governance column and filter (Managed / Not managed / Enrolment pending); Needs attention is a filter. The separate RENORYS-only table on that page is gone. Home's card tab reads "Managed by RENORYS". | — |
| Workspace Governance scope (migration `0025`) | Registered workspaces only: RENORYS-created or governed, plus existing sites and Teams an administrator registers (Administration → Workspace Registration, one by URL/ID or a CSV). No tenant-wide site listing or permission scan. Sites an earlier version discovered stay in the database but disappear from My Workspaces, Manage My Other Sites, Home counters, exports and Find & Request Access until registered | Register the existing sites that should be governed |
| Approval authority (no migration; JSON records) | Owners of a registered workspace approve access to it with no approver role; ownership is read from Microsoft 365 when they decide (new owners decide at once, removed owners can't). Administrators (`GOVERNANCE_ADMINS`, Workspace Governance Administrator) see and retry but never approve by default; `APPROVAL_ADMIN_OVERRIDE` no longer has an effect. The Workspace Approver role is division- or workspace-scoped only; a tenant-wide one assigned earlier grants nothing. Governance approvals (sensitive templates, ethical-wall sites, hidden labels) and the "requester is every owner" case of a new workspace go to delegated approvers. **An access request nobody but the requester could approve is refused when raised**, and a governance-stage request waits until a division approver is assigned | Assign Workspace Approver per division (or workspace) to the people who should give governance and division approvals; Settings → "Owner approvals for access", "Two owners for these labels", "Delegated approvers decide" |

At startup in staging or production, the API now logs a warning for `AUTH_MODE=header` and for `RENORYS_LICENCE_MODE=development` (D7).

## 4. Recommended activation order

1. Deploy with defaults (behaviour as today). Run the smoke tests.
2. Refresh the directory. Assign roles to Entra groups on the Identity page. Check the licence consumption preview.
3. Agree the commercial terms. REN-IT issues the signed licence. Switch to commercial mode.
4. Switch enforcement on for a pilot group first (in UAT this was verified with the test accounts). Keep break-glass recovery documented. It never bypasses commercial licensing.
5. Set the seat policy to enforce once the consumption figures are understood.

## 5. Rollback

- **Image:** point the Function App back at `polaris-api-func:249c1d7…`, and the web project at the previous deployment.
- **Database:**
  - `0023` and `0024` only add tables, so the previous code runs on the upgraded schema. A downgrade is not needed to roll back.
  - If one is wanted, `alembic downgrade 0022` drops only the new tables. This was verified locally.
- **Data:** the new tables hold derived data: the inventory, directory copy, role assignments and seats. Role assignments are the only data entered by people. Export them before downgrading if they matter.

## 6. Test evidence

| Kind | Result |
|---|---|
| API unit and integration tests (in-memory, mock Microsoft 365) | 1,146 passed, 26 skipped (the skipped ones need Postgres) |
| The same 26 against local Postgres 16 | All pass |
| Type check (tsc) | Clean |
| Design-system check | 2 existing findings in `restore-jobs.tsx`, unchanged |
| End-to-end (Playwright, both themes where the spec covers both), local API on Postgres | See the development log for the final run |
| UAT smoke test | The API and web on the latest commit are healthy, the database is ready, Graph is configured, and auth is required |
| Live Microsoft 365 | **Not exercised by automated tests.** UAT provisioning and access flows ran earlier with the test accounts; see `uat-handover.md`. |

## 6a. Performance review

The review was done from the code and the recorded benchmark. No load test was run against UAT or production.

- **Central inventory:**
  - Recorded benchmark (`scripts/bench/inventory_pg_bench.py`; 30,000 sites, 451,350 grants, 5,000 users, 2,000 groups) against a design target of p95 under 500 ms a page:
    - 9–22 ms a page for a typical person;
    - 16–57 ms for someone in 400 groups;
    - 3–11 ms for search.
  - Pages are keyset-paginated on `(lower(name), site_id)`.
  - Counts come from indexed grant lookups. `0023` and `0024` add 17 indexes.
- **Targeted updates instead of scans:**
  - Provisioning, membership changes (now including group changes, A3), archive and tenant-sync events update one workspace's inventory row.
  - Refresh updates at most 10 of the caller's workspaces, once every 20 seconds.
  - The daily full listing and the 300-sites-a-run permission slices are unchanged.
- **Entitlements:** resolved once per person and cached (300 s by default; shorter after a failure). Administrative views of other people resolve without the cache and take no seat (D2).
- **Known scaling limits** (fine at today's 76 workspaces, worth revisiting above a few thousand RENORYS workspaces):
  - RENORYS's own workspace records are read whole in 35 places: home counters, dashboard, approvals, reviews and violations.
  - Home's access and enrolment counts (A1) read the caller's lists from the same functions as My Requests & Approvals.
  - The registered-workspace refresh is single-flight in one process. More than one API replica needs the database lease from the design.
  - Behind Neon's pooler, each statement pays the `statement_cache_size=0` round trip.

## 7. Blockers and decisions for the owner

1. **Production deployment approval:** your explicit approval after review, as you required.
2. **Merge to `master`:** not done, as the brief required.
3. **Commercial licence:** the signed licence and commercial terms from REN-IT. The production signing key is not generated or stored here.
4. **`BLOB_ARCHIVE_ACCOUNTS`:** which storage accounts are approved for Blob Move.
5. **M2 without enforcement:** whether migrations should also wait for an engineer while enforcement is off. The current choice keeps today's behaviour.
6. **Division approvers:** who should hold Workspace Approver for each division. Until someone does, access requests to deal, DMS and External Collaboration workspaces, and new requests of those types past the owner's approval, wait or are refused.
7. **UAT data:**
   - Five hidden demo agent records (`agt-demo-*`) remain in the UAT store; deleting them needs your approval.
   - MyTestSite appears in Sites I Own after an owner's first Refresh.
8. **Microsoft limitations:**
   - Copilot Notebooks, Pages and retention have no API.
   - Information Barriers have no Graph API: RENORYS can't check an approval against barrier segments. Microsoft 365 still refuses an incompatible addition, which RENORYS reports as a failed (unverified) grant; RENORYS's own control is that ethical-wall workspaces always need a delegated governance approval.
   - Agent 365 data needs a licence (the tenant now shows an `AGENT_365` subscription; worth confirming).
   - Teams and SharePoint sites can't be opened by unlicensed test users.
9. **Not implemented** (in the matrix):
   - access requests expiring;
   - retry or discard of failed workspace requests on the approvals pages;
   - checking name clashes before approval;
   - preserving unique permissions on rehydrate;
   - recovering blob jobs after a restart;
   - a real Certifications page;
   - Foundry and Power Platform pages on live data.

## 8. Readiness assessment

- **Development:** complete for the agreed scope, apart from the items in section 7.8.
- **Automated tests:** green.
- **Live integration:** partly verified in UAT. Every live write path still needs your signed-in run (see the UAT handover checklist).
- **Production readiness:**
  - The code and migrations are ready to deploy with defaults, which keeps today's behaviour.
  - Commercial mode and enforcement are separate, later switches.
- **Recommendation:**
  - Deploy only after your personal UAT pass and approval, with the fresh-dump, upgrade and image steps in section 2, and the rollback in section 5 ready.
  - Do not switch on commercial mode or enforcement in the same change.
