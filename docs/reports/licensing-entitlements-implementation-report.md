# Licensing, entitlements and personalised governance: implementation report

Branch `feature/licensing-entitlements`, local commits only (nothing pushed, merged or deployed).
Date: 4 December 2026. Covers Phases 2–6, which build on the Licensing Phase 1 commits already on this branch.

---

## 1. Status at a glance

| | |
|---|---|
| Phases complete | 2 (My Workspaces), 3 (Find & Request Access), 4 (governance integration), 5 (module authorisation), 6 (commercial licensing hardening and security regression) |
| API tests | 1,070 passed, 25 skipped, 0 failed |
| Web | TypeScript clean; full Playwright suite 15 passed, 2 skipped, 1 environmental failure (see section 8) |
| Production enforcement | **Not enabled.** Enforcement and seat limits were switched on only in a local in-memory API to take the screenshots. |
| Azure / Microsoft 365 changes | None in Phases 2–6. No new permissions or admin consent. |
| Release blockers | 4, listed in section 17 |

---

## 2. What was built, by phase

| Phase | Commit | What it delivers |
|---|---|---|
| 2a | `56798d1` | A personalised Home (`GET /me/home`) built from the caller's entitlements, in both themes. |
| Section 10 | `bcf1aec` | Shared API security: badges, counts and metrics scoped to the caller. Tenant-wide figures are for platform administrators only. |
| 2 | `363dcce` | My Workspaces on one central tenant inventory (migration `0023`). Server-side filtering and views; reuses Manage Workspaces. |
| 3 | `2dbcdbf` | Find & Request Access. Security-trimmed search from 2 letters. Requests are routed to the primary and secondary owners. The owner approves, rejects, asks for more information or picks another eligible group. Access is provisioned, then read back before the request is Completed. Notifications, audit, time limits and retries are included. |
| 4 | `901df65` | Governance integration. Access Reviews see access granted through requests. A central My Requests & Approvals page uses one status vocabulary across modules. Ownership grants no authority over shared Entra groups. |
| 5 | `dc3a0a2` | Module authorisation in every module. A module licence never grants tenant-wide administration. `/blob-archive/config` no longer exposes storage details. Notifications follow entitlements. |
| 6 | `2502bc4` | A seat allocation policy; disabled accounts excluded; break-glass bounded by the licence; regression tests for direct API access and ID substitution; recovery documentation. |

---

## 3. What each licensed profile sees

Local demo tenant with enforcement on and a development licence of `workspace=3,migration=1` seats. The profiles are the CloudAventa test identities, using the demo directory's licensing groups.

| Profile | Groups | Modules | Notes |
|---|---|---|---|
| gov.admin | Platform administrator (`GOVERNANCE_ADMINS`) | Every licensed module, all of Administration | Tenant dashboard Home; takes no seat |
| Sofia Marchetti (owner) | RENORYS-Administrators (Workspace and Migration administrator) | Workspace (administrator) | **Migration refused: no seat free** (James holds the only one) |
| Priya Nair (user) | Workspace-Users, Copilot-Users | Workspace, Copilot | Personal Home with Workspace and Copilot sections |
| James Whitfield (user) | Migration-Users; Archive through a nested group | Migration, Archive | Holds the single Migration seat |
| Amara Okafor (user) | Workspace-Users; Archive through a nested group | Workspace, Archive | Archive & Restore without storage details |
| Tom Beckett | None | None | "No RENORYS services assigned" |

| Profile | Modern | Classic |
|---|---|---|
| Platform administrator, Home | ![](licensing-entitlements/modern-home-platform-admin.png) | ![](licensing-entitlements/classic-home-platform-admin.png) |
| Owner (Sofia), Home | ![](licensing-entitlements/modern-home-owner-sofia.png) | ![](licensing-entitlements/classic-home-owner-sofia.png) |
| User (Priya), Home | ![](licensing-entitlements/modern-home-user-priya.png) | ![](licensing-entitlements/classic-home-user-priya.png) |
| User (James), Home | ![](licensing-entitlements/modern-home-user-james.png) | ![](licensing-entitlements/classic-home-user-james.png) |
| No licence (Tom), Home | ![](licensing-entitlements/modern-home-unlicensed-tom.png) | ![](licensing-entitlements/classic-home-unlicensed-tom.png) |
| Archive & Restore (Amara, not an administrator) | ![](licensing-entitlements/modern-archive-user-amara.png) | ![](licensing-entitlements/classic-archive-user-amara.png) |
| Licensing: seats held, seat policy | ![](licensing-entitlements/modern-licensing-seats.png) | ![](licensing-entitlements/classic-licensing-seats.png) |

---

## 4. Owner and ordinary-user experience

- **Ordinary users** see:
  - only their licensed modules, in the menu, on Home, in notifications, in My Requests & Approvals and in every count;
  - workspaces they own, co-own or belong to;
  - sites they can find and request.

  Admin pages and tenant-wide figures are not shown, and the API refuses them (403) if called directly.
- **Owners** additionally see:
  - approvals for their sites (My Requests & Approvals → My approvals, and Find & Request Access → Approvals);
  - access reviews and certifications for the workspaces they are accountable for;
  - migrations that land in their workspaces, without the source location.
- **Module administrators** administer their modules only: never Licensing, never the rest of Administration.

| | Modern | Classic |
|---|---|---|
| Owner: approvals waiting | ![](licensing-entitlements/modern-approvals-owner-sofia.png) | ![](licensing-entitlements/classic-approvals-owner-sofia.png) |
| User: My Requests | ![](licensing-entitlements/modern-my-requests-user-priya.png) | ![](licensing-entitlements/classic-my-requests-user-priya.png) |
| Find & Request Access (user) | ![](licensing-entitlements/modern-find-access-user-priya.png) | ![](licensing-entitlements/classic-find-access-user-priya.png) |
| Find & Request Access (owner) | ![](licensing-entitlements/modern-find-access-owner-sofia.png) | ![](licensing-entitlements/classic-find-access-owner-sofia.png) |

---

## 5. Find & Request Access: owner approval and verified provisioning

1. **Search** starts after 2 letters. Results are trimmed to the caller: sites labelled Strictly Confidential are hidden from people without access (`ACCESS_REQUEST_HIDDEN_SENSITIVITIES`).
2. **Options** are the site's own SharePoint groups and levels, read live. Owners and Limited Access are never offered. A Team offers membership, or SharePoint-only access when `ACCESS_REQUEST_TEAMS_SHAREPOINT_ONLY` is on.
3. **Request:** a justification and an optional time limit. Duplicate requests and requests for access the person already has are refused.
4. **Routing:** the request goes to the primary and secondary owners, any of whom may decide, with email and RENORYS notifications. With no other owner, it goes to the module administrators. The requester can never decide their own request.
5. **Decision:** approve (optionally with a different eligible group), reject with a reason, or ask for more information. Decisions are compare-and-set, so two concurrent approvals produce one decision.
6. **Provisioning:**
   - the owner's authority and the requester's account are checked again;
   - access is granted;
   - the grant is **read back** before the status becomes Completed;
   - a failed grant shows Failed, with controlled retries, and is idempotent;
   - time-limited access is removed when it ends.
7. **Afterwards:** the grant appears in Access Reviews ("granted since the last review"), and the review becomes Due again. Everything is audited.

| Step | Screenshot |
|---|---|
| Search (modern) | ![](licensing-entitlements/access-modern-tom-search.png) |
| Request form | ![](licensing-entitlements/access-modern-tom-form.png) |
| Sent, awaiting the owner | ![](licensing-entitlements/access-modern-tom-sent.png) |
| Owner's approve dialog | ![](licensing-entitlements/access-modern-sofia-approve-dialog.png) |
| Completed, verified | ![](licensing-entitlements/access-modern-tom-completed.png) |
| Classic: search, owner approvals, completed | ![](licensing-entitlements/access-classic-james-search.png) ![](licensing-entitlements/access-classic-sofia-approvals.png) ![](licensing-entitlements/access-classic-james-completed.png) |

RENORYS never grants SharePoint content access on the strength of the cached inventory alone: every grant is revalidated live.

---

## 6. Commercial licensing and group entitlements

- **Licence:**
  - an Ed25519 token signed by REN-IT and bound to the Entra tenant, verified offline;
  - in commercial mode, a missing or invalid licence licenses **nothing**;
  - expired modules work through their grace period, then stop.
- **Group entitlements:**
  - Entra groups are mapped to modules and roles (user, module administrator, licensing administrator);
  - nested groups count;
  - several groups granting the same module count once;
  - disabled or expired assignments grant nothing.
- **Seat policy** (new in Phase 6):
  - `report` (the default): count and flag "Over licence";
  - `enforce`: a seat per person from first use, with an atomic compare-and-set per module;
  - seats are released when someone is no longer entitled, when their account is disabled, by Reclaim seats, or by an administrator;
  - platform administrators take no seat.
- **Disabled accounts** get nothing and aren't counted.
- **Cache:** membership is cached for 300 s by default. Any change to assignments or settings, and Refresh entitlements, invalidates it at once. A failed check is retried within 15 s and denies access while enforcement is on.
- **Break-glass** suspends group checks only. The licence, expiry and seat limits stay in force. It is audited.
- **Administrator separation:**
  - platform administrators (`GOVERNANCE_ADMINS`);
  - deployment licensing administrators (`RENORYS_LICENSING_ADMINS`);
  - licensing administrators by group, who can't grant their own role;
  - module administrators, who administer their modules only.

Runbook: [`docs/design/licensing-operations.md`](../design/licensing-operations.md). It covers modes, signing, roles, `GOVERNANCE_ADMINS`, enforcement, seats, recovery, module scope and live tests.

---

## 7. Security validation

| Area | How it was validated |
|---|---|
| Licence validation (signed, altered, other tenant, untrusted key, expired, commercial without licence) | `test_entitlements.py` |
| Group entitlements, nested and multiple groups, entitlement removal, cache invalidation | `test_entitlements.py`, `test_licence_seats.py` |
| Seat enforcement, concurrency (20 racing claims → 1 seat), no release on failed checks | `test_licence_seats.py` |
| Disabled users (entitlement, seats, counting; access-request provisioning) | `test_licence_seats.py`, `test_access_requests.py` |
| Expired or invalid licence, including during break-glass | `test_entitlements.py`, `test_licence_seats.py` |
| Admin role separation (module admin ≠ licensing admin; a licensing-admin group can't grant its own role) | `test_entitlements.py`, `test_security_regression.py` |
| Direct API access: **every** plain GET route of every module router returns 403 without the module | `test_security_regression.py` |
| Resource authorisation (archive storage details, drive-to-site binding, migration source owner-only, Power Platform tenant views) | `test_blob_archive.py`, `test_source_site_authz.py`, `test_pp_governance.py`, `test_migrations.py` |
| Shared API security and unauthorised discovery (trimmed counts, search trimming, hidden sensitivities) | `test_shared_api_scope.py`, `test_access_requests.py` |
| ID substitution (another person's request id: no read, decision or action) | `test_access_requests.py` |
| Approval authority, no self-approval, an owner who lost ownership, concurrent and duplicate approvals | `test_access_requests.py`, `test_my_requests.py` |
| Provisioning verification (never Completed without read-back; retries) | `test_access_requests.py` |
| Notifications filtered by entitlement | `test_my_requests.py` |

An independent read-only authorisation audit of every module's routes was run in Phase 5. Every gap it found was fixed. Residual low risks are documented in the runbook, section 6:

- `/health` is unauthenticated;
- 403 versus 404 on random GUIDs;
- agent owners recertify their own agents (a policy choice);
- migration loss reports show relative paths.

---

## 8. Test results

| Suite | Result |
|---|---|
| API (pytest) | **1,070 passed, 25 skipped**, 0 failed |
| TypeScript (`tsc --noEmit`) | Clean |
| Design-system check | 2 warnings, both in `restore-jobs.tsx` and present before this branch |
| Playwright (full suite, local) | **15 passed, 2 skipped, 1 failed.** The failure is `diagnostics.spec.ts`, which expects Postgres storage while the local API runs in memory; CI uses Postgres. |
| Ruff | New code is clean; the remaining findings were already there (mostly B008 `Depends` defaults, the repository's FastAPI convention) |

Phase 6 also repaired `create-workspace.spec.ts`, which had been stale since the personal Home (Section 10). The create path now runs as an ordinary requester and keeps segregation of duties.

---

## 9. Performance

Local API (in-memory store, Microsoft Graph off), 40 sequential calls per endpoint per identity:

| Endpoint | p50 | p95 |
|---|---|---|
| `/me/entitlements` | 1.6–1.9 ms | ≤ 3.6 ms |
| `/me/home` | 3.0–3.4 ms | ≤ 5.7 ms |
| `/me/workspaces` | 2.5–2.6 ms | ≤ 3.4 ms |
| `/me/requests`, `/me/approvals` | 2.0–2.4 ms | ≤ 3.2 ms |
| `/notifications` | 1.8 ms | ≤ 2.9 ms |
| `/access/search?q=fin` | 2.4–2.5 ms | ≤ 3.9 ms |
| `/blob-archive/config` | 2.1–2.2 ms | ≤ 4.2 ms |

These figures show what RENORYS's own logic costs. In production, Graph and Postgres latency dominate. Mitigations:

- entitlements are cached per person, for 300 s by default;
- enforced seats add one record read per seat-limited module per cache miss;
- the site-inventory search uses `pg_trgm` indexes (migration `0023`).

A Postgres-scale benchmark exists locally (`scripts/bench/site_inventory_bench.py`), deliberately untracked and not rerun for this report.

---

## 10. Commits and changed files

```
2502bc4 Phase 6: seat allocation policy, disabled accounts, break-glass bounds, security regression
dc3a0a2 Phase 5: module licensing and resource authorisation across modules
901df65 Phase 4: governance integration and central My Requests & Approvals
2dbcdbf Phase 3: Find & Request Access with owner approval and verified provisioning
363dcce Phase 2: My Workspaces on one central tenant inventory
bcf1aec Section 10: shared API security; Phase 2 badges and metrics scoped to the caller
56798d1 Phase 2a: personalised Home from the caller's entitlements (GET /me/home), both themes
6a7160f Licensing test identities (Phase 1)
f093181 Licensing Phase 1 additions
85aab6e Licensing and entitlements (Phase 1)
```

Branch versus `master`: 121 files changed, about 14,400 lines added. `git diff --stat master..HEAD` gives the full list. The main new modules are:

- **API:**
  - `app/services/entitlement_service.py`, `licence_seats.py`, `access_request_service.py`, `my_work_service.py`, `inventory_service.py`;
  - `app/domain/entitlements.py`, `licence_signing.py`, `access_request.py`;
  - routes `entitlements.py`, `access_requests.py`, `home.py`, `my_workspaces.py`; `app/api/authz.py`.
- **Web:**
  - `components/shared/governance/licensing-page.tsx`;
  - `components/shared/access/find-access.tsx`;
  - `components/shared/my-work/my-requests-page.tsx`;
  - `components/shared/home/personal-home.tsx`;
  - `hooks/use-entitlements.ts`;
  - `lib/api/entitlements.ts`, `access-requests.ts`, `my-work.ts`.

Each phase's decisions and actions are recorded in `docs/development-log.md`.

---

## 11. Database migrations

- **`0023_site_inventory`** (Phase 2): additive and idempotent.
  - Adds `pg_trgm`.
  - Adds missing columns to the existing directory tables.
  - Creates the site inventory, SharePoint groups, site grants, membership closure, checkpoints and scan queue.
  - Downgrade drops only what it adds.
- **No other schema change.** Assignments, licensing configuration, seats (`licence-seats`) and access requests (`access-request`) are records in the existing `app_records` table. Phase 6 added a `create` (insert-if-absent) operation on that store, with no schema change.

---

## 12. Deployment configuration

| Setting | Purpose | Production value |
|---|---|---|
| `RENORYS_LICENCE_MODE` | `development` or `commercial` | **`commercial`**. The code default is `development`; see blocker 2 |
| `RENORYS_LICENCE` | Signed REN-IT licence token | Issued by REN-IT for the tenant (a secret) |
| `RENORYS_LICENSED_MODULES`, `_SEATS`, `_EXPIRES`, `_GRACE_DAYS` | Development-only unsigned licence | Ignored in commercial mode |
| `GOVERNANCE_ADMINS` | Platform administrators | 2–3 named cloud-only accounts with phishing-resistant MFA |
| `RENORYS_LICENSING_ADMINS` | Deployment licensing administrators | Named accounts; at least one active |
| `RENORYS_ENTITLEMENTS_BREAK_GLASS` | Recovery only | Unset |
| `ACCESS_REQUEST_TEAMS_SHAREPOINT_ONLY` | Offer SharePoint-only access for Teams sites | `true` (default) |
| `ACCESS_REQUEST_HIDDEN_SENSITIVITIES` | Labels hidden from search for people without access | `Strictly Confidential` (default) |
| `AUTH_MODE` | Entra token validation | `required` |

Enforcement (`enforced`) and the seat policy (`seatPolicy`) are stored settings changed on the Licensing page. They are **off** and `report` by default, and remain so.

---

## 13. Microsoft API permissions

**No new permissions and no admin consent** were needed in Phases 2–6. The existing registrations cover everything:

- Graph `Sites.FullControl.All`, `Group.ReadWrite.All`, `User.Read.All` (which includes `accountEnabled`), and `AuditLogsQuery.Read.All`;
- SharePoint `Sites.FullControl.All`.

See `docs/design/site-discovery-inventory.md` and `docs/decisions/0001-sharepoint-site-access.md`.

---

## 14. Platform limitations (documented, not simulated)

- SharePoint has no per-library permission for "may use the app identity", so RENORYS enforces it before every app-identity read.
- Graph doesn't push access changes between syncs. Caches expire, and every grant is revalidated live before provisioning.
- Copilot notebooks, pages and prompts are private per person, and Graph offers no per-person list. Home shows findings for content the person owns.
- Without an Agent 365 licence, Agent-365-only data is shown as unavailable rather than estimated.
- Entra sign-in blocking for disabled accounts is Microsoft's. RENORYS also checks `accountEnabled` whenever an entitlement is recomputed, so an existing token for a disabled account gets nothing once the entitlement cache expires (300 s by default; Refresh entitlements clears it at once).

---

## 15. Known defects and gaps (non-blocking)

1. **No-seat explanation on Home.** A person refused a module for lack of a seat doesn't see that module on Home or in the menu. They see the reason only as a 403 message if they open it directly. `noSeat` is already in `/me/entitlements`, so a small UI addition would fix this.
2. **`diagnostics.spec.ts`** fails against a local in-memory API (it expects Postgres). This is environmental.
3. **Design-check warnings** in `restore-jobs.tsx` (2), present before this branch.
4. **Turning an approved enrolment into a managed workspace** is still an administrator follow-up (Phase 4).
5. **Policy Violations** has no rule yet for access requests stuck in Failed.

---

## 16. Recovery and rollback

- **Lock-out:** use break-glass (`RENORYS_ENTITLEMENTS_BREAK_GLASS=true`, then restart). Group checks are suspended; the licence and seats still apply. The runbook, section 5, has the step-by-step and a table of other recovery cases (lost licensing administrator, stale membership, full module, expired licence, Graph outage).
- **Feature rollback:**
  - switch enforcement off on the Licensing page; everyone keeps every licensed module, as before;
  - set the seat policy back to `report`;
  - neither loses data.
- **Code rollback:** revert to `master`. Migration `0023` can stay (it is additive) or be downgraded, which drops only its own objects. The `app_records` kinds added here are ignored by older code.

---

## 17. Production readiness and remaining release blockers

The code is ready for review and for a staging deployment with enforcement **off**. Before production enforcement, these four blockers remain:

1. **REN-IT production signing key.** `TRUSTED_KEYS` is empty, so no commercial licence can verify yet. REN-IT must generate the key pair outside every customer system, keep the private key in REN-IT's vault, and ship its public key in a RENORYS release. The key was not generated or stored here, by design.
2. **`RENORYS_LICENCE_MODE` defaults to `development`.** A customer deployment that omits it would run with the unsigned all-modules licence. Every customer deployment must set `commercial` until REN-IT decides whether to change the code default (a commercial decision, which affects existing development environments).
3. **Commercial decisions on seats:**
   - the default seat policy (`report` today);
   - whether module administrators hold seats (they do today);
   - whether platform administrators do (they don't today).
4. **Live verification on the CloudAventa test tenant** (runbook, section 7):
   - nested groups;
   - disabled test account;
   - seat race across two replicas;
   - real SharePoint and Teams provisioning;
   - break-glass on the Container App;
   - a signed licence.

   These need Graph on, and test identities only.

Not done, as instructed: no push, merge or deployment, and production licensing enforcement has not been enabled.
