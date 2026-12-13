# RENORYS feature completion register

The permanent record of what is built, how it was validated, and what is still outstanding.

**Status values:**

| Status | Meaning |
|---|---|
| **Production Ready** | Technically complete and validated. The feature is frozen. |
| **Manual Acceptance Pending** | Technically complete; only the owner's business or visual acceptance remains. |
| **In Progress** | Under development. |
| **Blocked** | Cannot proceed until the named dependency is resolved. |
| **Planned** | Not started. |

**Rules:**
- *Production Ready — Pending Release Approval* means technically ready. It does **not** authorise production deployment.
- A Production Ready feature is reopened only for a genuine defect, a security vulnerability, a new requirement or a dependent regression.
- Manual acceptance is recorded separately. It does not hold a technically complete feature at In Progress.

**Release-level blocker (not a feature defect):** the 7 December credential exposure. See [security/credential-rotation-procedure.md](security/credential-rotation-procedure.md). No release goes to production until it is contained.

**Commit references:** all are on branch `feature/licensing-entitlements`. The baseline tag is `saas-admin-v1-dev-baseline-2026-12-07`.

**Common evidence for every row:**
- API suite: 1250 passed, 27 skipped, at `7f2256a`.
- Browser tests: administration and regression specs, 30 of 30 passed, at `7f2256a`.
- UAT validation: see the development log.

**Production deployment:** no feature in this register is deployed to production.

## SaaS Administration V1

| Feature | Implementation status | Commit | Technical validation evidence | Outstanding dependencies | Manual acceptance | Production readiness |
|---|---|---|---|---|---|---|
| Administration Overview | Production Ready | `c09d943` | e2e `administration.spec.ts` (both themes); screenshots `e2e/test-results/administration/*-overview.png` | — | Pending (visual) | Production Ready — Pending Release Approval |
| Service Management | Production Ready | `7dc4344`, `9f9fc1c`, `c09d943` | `test_service_admin.py`; e2e switch-off dialog; UAT: each service switched off and on, then restored (7 Dec) | — | Pending (visual) | Production Ready — Pending Release Approval |
| Independent service ON/OFF controls | Production Ready | `7dc4344` | `ActivationOverHttpTests`; UAT: a user is refused while the service is off ("disabled for your organisation") | — | Pending | Production Ready — Pending Release Approval |
| Licensing interface | Production Ready | `9f9fc1c`, `c09d943` | e2e licensing (both themes); `MonitorTests` | — | Pending (visual) | Production Ready — Pending Release Approval |
| Commercial entitlement management (REN-IT capacity and entitlements, read-only to customers) | Production Ready | `9f9fc1c` | `test_user_access.py` licensing tests; addresses are never returned | REN-IT signed licence for commercial mode (release item) | Pending | Production Ready — Pending Release Approval |
| Licence allocation (capacity check on assignment) | Production Ready | `9f9fc1c` | `CapacityTests`, including concurrent allocation | — | Pending | Production Ready — Pending Release Approval |
| Users & Access (list, groups, add, user panel) | Production Ready | `9f9fc1c`, `c09d943` | `UsersAndAccessTests`; e2e: a person with no access is given Workspace Governance User, then it is removed; UAT John Smith journey (7 Dec) | — | Pending (visual; John Smith UI journey) | Production Ready — Pending Release Approval |
| Administration audit | Production Ready | `9f9fc1c`, `c09d943` | e2e Audit → Administration tab; refusals audited (`SecurityReviewTests`) | — | Pending (visual) | Production Ready — Pending Release Approval |
| Administration authorisation corrections | Production Ready | `53baebb` | `SecurityReviewTests` (8 tests); UAT: John Smith and Arjun Patel refused before any data or confirmation | — | Not required | Production Ready — Pending Release Approval |
| CSV export security (formula escaping) | Production Ready | `53baebb` | `test_exported_cells_never_start_a_formula` | — | Not required | Production Ready — Pending Release Approval |
| First-administrator tenant validation (fails closed) | Production Ready | `7dc4344`, `53baebb` | `BootstrapTests`, `BootstrapFailsClosedTests`; UAT bootstrap provisioned Cloud Aventa once | — | Not required | Production Ready — Pending Release Approval |
| Commercial notification implementation (85/95/100 %, outbox, retry, approved fields only) | Production Ready | `9f9fc1c`, `53baebb` | `MonitorTests`, `CommercialConfidentialityTests` | The recipient address: configuration pending (see H) | Not required | Production Ready — Pending Release Approval |
| Security review fixes (last administrator serialised; atomic refusal; sanitised delivery errors) | Production Ready | `53baebb` | `SecurityReviewTests` | — | Not required | Production Ready — Pending Release Approval |
| Navigation fails closed | Production Ready | `7dc4344` | e2e `personalised-access.spec.ts` and `administration.spec.ts` (Tom sees "No RENORYS services assigned") | — | Pending (visual) | Production Ready — Pending Release Approval |

## Finalisation items (7 December 2026)

| Item | Feature | Implementation status | Commit | Technical validation evidence | Outstanding dependencies | Manual acceptance | Production readiness |
|---|---|---|---|---|---|---|---|
| A | Provider/customer administration separation (`GOVERNANCE_ADMINS` is not automatically a Service Administrator) | Production Ready | `7f2256a` | `ProviderCustomerSeparationTests` (3, including explicit appointment kept); fails on the old rule; UAT read check: Cloud Aventa remains the only Service Administrator through its explicit assignment | Owner decision on who stays in `GOVERNANCE_ADMINS` in production | Not required | Production Ready — Pending Release Approval |
| B | No Service Administrator self-assignment of service roles | Production Ready | `7f2256a` | `test_a_service_administrator_cant_give_themselves_service_access`, `test_existing_combined_access_is_kept_and_can_be_given_up` | — | Not required | Production Ready — Pending Release Approval |
| C | Database-backed last-Service-Administrator protection (several instances) | Production Ready | `7f2256a` | `TestRecordLockAcrossInstances` (two engines, real Postgres); `RecordLockTests`; race test | — | Not required | Production Ready — Pending Release Approval |
| D | Home workspace card from the registered inventory | Production Ready | `7f2256a` | `test_homes_card_lists_the_workspaces_in_the_persons_inventory`; personalised-access e2e | — | Pending (visual) | Production Ready — Pending Release Approval |
| E | Directory refresh: scheduled sync beside Refresh directory | Production Ready | `7f2256a` | `test_directory_schedule.py` (new Entra user appears without Refresh directory; no repeat within the interval) | — | Not required | Production Ready — Pending Release Approval |
| F | Workspace provisioning race (Completed only once registered) | Production Ready | `7f2256a` | `test_completed_is_published_only_once_the_workspace_is_in_the_inventory` (fails on the old code); e2e "a site just created is in Sites I Own at once" | — | Not required | Production Ready — Pending Release Approval |
| G | Pagination and counters (more than 50 workspaces) | Production Ready | `7f2256a` | e2e "every counter is its rows" passes with 51 rows (failed before) | — | Not required | Production Ready — Pending Release Approval |
| H | Commercial notification recipient: secure configuration | Production Ready (configuration pending) | `7f2256a` | `CommercialRecipientConfigurationTests`; recipients supplied as a Container App secret reference | **Configuration pending:** REN-IT recipient address and approved domain | Not required | Production Ready — Pending Release Approval |
| I | UAT test assignment: jp.krish Workspace Governance User +30 days | Production Ready (UAT data change) | n/a (UAT data) | Extended to 2027-01-06 23:59 UTC; audited | — | Not required | UAT only (no production change) |

## RenSpace V1

Branch `feature/renspace-v1`, from tag `saas-admin-v1-dev-baseline-2026-12-07`. Specification:
[specs/RENSPACE-V1-SPECIFICATION.md](specs/RENSPACE-V1-SPECIFICATION.md) (Part 1, Part 2 "Outstanding Implementation and UAT Acceptance", Part 3 "Final Closure and UAT Acceptance Preparation", Part 4 "Consolidated UAT Findings and Targeted Refinement", and Part 5 "Final Targeted UAT Refinements").
From Part 5 the customer-facing name of the workspace governance service is **Workspaces** again (it was shown as RenSpace in Parts 1 to 4). Internal identifiers
(module `workspace`, routes, tables, entitlement and role ids) are unchanged, and so is the behaviour of SaaS Administration V1.

**Release status of every row: Implemented — Pending UAT Acceptance. Nothing here is production-ready, and production deployment is not authorised.**
The requirement-by-requirement view, with evidence and limitations, is the traceability matrix in
[reports/renspace-v1-delivery-report.md](reports/renspace-v1-delivery-report.md).

| Stage | Feature | Status | Commit | Automated evidence | Outstanding |
|---|---|---|---|---|---|
| 1 | Branding, palette and navigation, Modern and Classic | Implemented — Pending UAT Acceptance | `8fff5e0`, `b3617cf` | `renspace.spec.ts`; `personalised-access.spec.ts`; measured contrast in `app/globals.css` | Visual acceptance in both themes |
| 2 | Landing page; Approvals, Access Reviews and Guest Access offered only to people with that responsibility | Implemented — Pending UAT Acceptance | `8fff5e0` | `tests/test_renspace.py`; `renspace.spec.ts` | Visual acceptance |
| 3 | Business and technical ownership model: configurable, off by default; honest "separated / not separated" statement | Implemented — Pending UAT Acceptance. **Enforcement against Microsoft 365 is unverified** | `25da678` | `tests/test_ownership.py` (in-memory provider) | The UAT technical identity and test workspaces; then the validation plan in `design/renspace-ownership.md` |
| 4 | Create Workspace, Find & Request Access, My Requests, Approvals, Access Reviews under RenSpace | Implemented — Pending UAT Acceptance | `e5d34a0` | `renspace.spec.ts`, `find-access.spec.ts`, `my-requests.spec.ts`, `workspace-governance.spec.ts` | Visual acceptance |
| 5 | Previous navigation hierarchy restored (Migrations and Archive & Restore back in place); RenSpace display labels in Administration (service and role names only) | Implemented — Pending UAT Acceptance | `b3617cf` | `personalised-access.spec.ts`; `administration.spec.ts`; `renspace-evidence.spec.ts` (four sidebars) | Visual acceptance |
| 6 | Business Owner changes (add, replace, remove, transfer primary) and guest access (add an existing guest, remove) by request and approval; no self-approval; direct owner changes closed; administrator exception off by default | Implemented — Pending UAT Acceptance | `8748895` | `tests/test_workspace_changes.py` (33); `tests/test_workspace_access.py` | Live approval against Microsoft 365 in UAT. Decision: single-owner workspaces with no delegated approver |
| 7 | Access reviews decide every kind of access and name what can't be reviewed; requests in My Requests, Approvals and Guest Access; guest expiry lapses | Implemented — Pending UAT Acceptance | `694506c` | `tests/test_review_scope.py`; `tests/test_governance.py` | Channel membership is not reviewed (not read) |
| 8 | Ownership preview, rollback, administrator's reconciliation API (standalone sites: see stage 13) | Implemented — Pending UAT Acceptance. **Reconcile and rollback against Microsoft 365 are unverified** | `439d8ca` | `tests/test_ownership.py` (preview, rollback, routes) | The validation plan |
| 9 | UI: ownership change requests, actionable Guest Access, review decisions, Ownership Reconciliation page | Implemented — Pending UAT Acceptance | `385f711` | `renspace-governed-changes.spec.ts` (5 tests in each theme, including 390 and 820 px) | Visual acceptance. The approved guest path is covered by API tests, not in the browser |
| 10 | Old UAT deployment script restricted; Guest Access bounded for large estates; ownership validation plan and limitations documented | Implemented — Pending UAT Acceptance | `731840f` | `tests/test_renspace.py::GuestAccessBoundTests`; UAT rollback drill (development log) | Owner approval of the script's retirement (security document, 7.4) |

| 11 | Refusals by the service-entitlement guard are audited (disabled service, missing entitlement, no licence seat, unverified, missing permission), with repeats suppressed and nothing sensitive stored | Implemented — Pending UAT Acceptance. **Not yet observed in UAT with signed-in accounts** | `6ff0eb5` | `tests/test_denial_audit.py` (10) | Acceptance checklist, section 15. [security/service-refusal-audit.md](security/service-refusal-audit.md) |
| 12 | Single-owner workspaces: approval precedence (another Business Owner, then a delegated Workspace Approver, then a scoped administrator as an audited exception with a mandatory justification); never self-approval; last owner protected | Implemented — Pending UAT Acceptance | `6ff0eb5` | `tests/test_workspace_changes.py` (45, including the exception over HTTP with the real permission check); `renspace-closure.spec.ts` | Acceptance checklist, 9.7 to 9.11 |
| 13 | Standalone SharePoint site ownership: separation model (Owners group, Members group, direct Full Control, site collection administrators visible), exception reporting, preview, controlled execution, rollback | Implemented — Pending UAT Acceptance. **The SharePoint provider has never been run against a tenant; enforcement is off** | `452b842` | `tests/test_standalone_ownership.py` (27, in-memory stand-in); `renspace-closure.spec.ts` | Validation plan scenario S1, with the approved identity and test site |
| 14 | Technical ownership identity supplied by UPN or object ID; readiness check in Ownership Reconciliation (found, member account, enabled). No name built in, no password held | Implemented — Pending UAT Acceptance. **The proposed UAT account has not been looked up or assumed to exist** | `452b842` | `tests/test_standalone_ownership.py::TechnicalIdentityTests` | The owner provisions the identity and confirms it holds no administrator role |
| 15 | Guest Access paged and searched on the server (PostgreSQL filters, counts and pages; one page reaches the browser); landing figures and sidebar counters fast on a 30,000-workspace estate, with a tenant-, person- and permission-aware cache emptied on any change | Implemented — Pending UAT Acceptance | `452b842` | `tests/test_renspace.py`; `tests/test_page_cache.py` (17); `tests/test_repositories.py::TestScopePaging` (5, PostgreSQL); benchmark in the delivery report | Migration `0026` (an index only) is not applied to UAT: optional, see the delivery report |
| 16 | Controlled retirement plan for the old UAT deployment script; rollback verified for the current release | Plan written and approved in principle. **Steps that touch production await separate approval** | Documentation only (the commit after `452b842`) | UAT deploy and rollback drill (development log, 8 December 2026) | [security/credential-rotation-procedure.md](security/credential-rotation-procedure.md), section 7.4 |
| 17 | My Workspaces in four tabs (All Workspaces, Owned by Me, Shared with Me, Favourites) with filters for type, governance, role, division, sensitivity and needs attention; "Manage My Other Sites" is Owned by Me filtered to Registered only; governance wording Managed / Registered only / Enrolment pending. Supersedes the seven views of stage 5 and of "Manage Workspaces" above | Implemented — Pending UAT Acceptance | `58951e5`, `76f834b` | `tests/test_my_workspaces.py`; `my-workspaces.spec.ts`, `manage-workspace.spec.ts`, `renspace-refinement.spec.ts` | Signed-in acceptance |
| 18 | Navigation of four entries; My Tasks with My Requests, Approvals and Access Reviews (earlier addresses open their tab); guest access managed in the workspace by its owners, tenant-wide list for administrators. Supersedes the navigation of stages 2 and 4 | Implemented — Pending UAT Acceptance | `76f834b`, `556f374` | `tests/test_renspace.py`; `renspace.spec.ts`, `renspace-refinement.spec.ts`, `my-requests.spec.ts` | Signed-in acceptance |
| 19 | How a person has access: "Access via" on each row; each path in the details (direct, group, nested group, Microsoft 365 group role), once each; Team membership told apart from SharePoint-only access; Find & Request Access recognises existing access | Implemented — Pending UAT Acceptance. **Live group names and the Team link have only run against the in-memory provider** | `58951e5`, `76f834b` | `tests/test_my_workspaces.py`, `tests/test_access_requests.py`; `renspace-refinement.spec.ts` | Signed-in acceptance against the tenant. Rows verified before this release show a generic source until verified again |
| 20 | Enrolment of a registered workspace: request, track, approve / reject / ask for information, onboarding details confirmed at approval, Managed only when onboarding succeeds; no self-approval; a clear statement and remedy when nobody is eligible. Approval changes nothing in Microsoft 365 | Implemented — Pending UAT Acceptance. **The pending `NonRenSpaceTeams` request was left untouched for signed-in validation** | `58951e5`, `76f834b`, `556f374` | `tests/test_my_workspaces.py` (enrolment tests); `renspace-refinement.spec.ts` | Signed-in acceptance; a second eligible approver in UAT if Cloud Aventa is the only one |
| 21 | Three separate "last checked" times (refreshed by you, inventory synchronisation, membership check) beside the unchanged manual Refresh; synchronisation design and limits documented | Implemented — Pending UAT Acceptance | `58951e5`, `76f834b` | `tests/test_my_workspaces.py::test_the_three_times_are_separate`; `renspace-refinement.spec.ts` | Site-level permission changes are not within five minutes at 10,000+ workspaces without Refresh or Verify now (delivery report P4.5) |
| 22 | Access Reviews paged, searched and counted on the server (30 KB a page against 18 MB at 15,000 workspaces); performance measured at 10,000 and 15,000 registered workspaces | Implemented — Pending UAT Acceptance | `58951e5`, `76f834b`, `556f374` | `tests/test_my_requests.py`; `scripts/bench/renspace_pg_bench.py` (`BENCH_SET=refinement`); delivery report P4.6 | An administrator's first landing view misses the 2 s target when not cached; tab switch misses 500 ms locally; migration `0026` not applied to UAT |
| 23 | Customer-facing name "Workspaces" restored (UI, Administration role and service names, API messages); internal services, endpoints, routes, entities and permission identifiers unchanged | Implemented — Pending UAT Acceptance | `7f0c77d`, `5f72fb9` | `renspace.spec.ts`; `administration.spec.ts`; `tests/test_user_access.py` | Signed-in acceptance |
| 24 | Staging navigation in both themes: Workspaces (My Workspaces, Create, Manage, Find & Request Access, My Tasks), SharePoint & Teams Governance, Operations (hidden without Migration and Archive & Restore), Environments, Agents, Administration, Training Materials; every icon kept. Supersedes the navigation of stage 18 | Implemented — Pending UAT Acceptance | `7f0c77d` | `renspace.spec.ts`; `personalised-access.spec.ts` | Signed-in acceptance |
| 25 | My Tasks: My Requests is one list with no nested tabs, each request once; a request opens to its type, workspace, requester, submitted date, status, who can decide or the role required, stage, next action and history, read from the request's own record. Approvals leaves out the person's own requests | Implemented — Pending UAT Acceptance | `7f0c77d` | `tests/test_my_requests.py`; `my-requests.spec.ts`, `renspace-refinement.spec.ts`, `renspace-governed-changes.spec.ts` | Signed-in acceptance |
| 26 | Create Workspace looked different on another computer: the theme is per browser and the default was Classic. Default now Modern; Classic start box compact. My Tasks loads 1 call instead of 5 | Implemented — Pending UAT Acceptance | `7f0c77d` | Before-and-after captures and journey timings (delivery report P5.2, P5.3) | Tab switch, search for owners and users, `/me/home` and uncached counters miss their targets in both releases; UAT scales to zero (min replicas decision) |
| 27 | Enrolment authority investigated (Nithish, platform administrators, Service Administrator, single Service Administrator); administrative enrolment route recommended | **Recommendation only — not implemented.** Needs product owner approval | Documentation only | — | Product owner decision (delivery report P5.4) |
| 28 | Performance at 10,000 and 15,000 registered workspaces with group and nested-group grants and 20 people at once: fewer round trips (idle-only ping, single-statement pages, parallel reads), a person's Home reads only their own workspaces, pool 20, counters computed once when asked for twice. Every target met for people who are not administrators (local) | Implemented — Pending UAT Acceptance. **Local figures, not UAT.** The administrator's uncached Home, metrics and counters remain ~2–3 s | `2a3cbc8` | `test_personal_home.py`, `test_page_cache.py`, `test_session_ping.py`; `renspace_pg_bench.py`; delivery report P6.2 | Administrator figures in SQL need the Phase 2 date-column migration |
| 29 | Request timing: route template, status, duration and SQL count per API request in the log, and `Server-Timing: app;dur=N` on each response; no user or identifier logged; `REQUEST_TIMING=off` | Implemented — Pending UAT Acceptance | `2a3cbc8` | `test_request_timing.py` | Signed-in UAT timings (checklist section 18) |
| 30 | People and groups: RENORYS Business Owners (Primary, Secondary) shown apart from Microsoft 365 group owners; SharePoint Owners at Full control; groups open in place with nested groups, Direct and "Through this group", on-request Everyone and explicit empty / not shown / not resolved states; System Account and the claims protected. In Manage Workspaces (both themes), unique permissions and the access review | Implemented — Pending UAT Acceptance. **FA-TrudoProject-INT not read live** | `cf9de04` | `test_workspace_access.py`, `test_permissions.py`; `manage-workspace.spec.ts` (both themes); before-and-after screenshots | Checklist 18.11–18.14 in UAT |
| 31 | Administrative enrolment (N5), UAT min replicas (N6), migration `0026` | **Proposal, estimate and plan only — not implemented** | Documentation only | — | Product owner decisions (delivery report P6.4, P6.6, P6.7) |
| 32 | Phases 2–5 (lifecycle governance) and addendum B (automated recertification, mapped onto Phase 3) | **Not started — gap analysis and sequence only** | Documentation only | — | Phase 2 approval (delivery report P6.8) |
| 33 | Addendum C: Unique Permissions with compact figures, last successful scan and completeness, server-side search, filters and paging, a tree read one level at a time, Excel export from stored results (separate from Scan again), last results kept on a failed rescan; security groups searched and paged with owners shown apart from members (Contact kept); reporting-only group snapshots that never authorise. Both themes | Implemented — Pending UAT Acceptance. **Not run on the CloudAventa UAT workspaces with a signed-in user; migration `0027` not applied to UAT (N9)** | This change | `test_permission_inventory.py` (incl. PostgreSQL parity); `manage-workspace.spec.ts` (both themes); local benchmark at 50,000 and 100,000 items (delivery report P6.15) | Checklist section 19 in UAT; N9 |
| 34 | Addendum D: why Cloud Aventa holds Full Control on workspaces (creator defaulted to Primary Business Owner; standing `SITE_COLLECTION_ADMINS`; `GOVERNANCE_ADMINS`; site administrator shown as a revocable library grant), System Account, review eligibility; proposed corrections R1–R7 and an Ownership & Recovery break-glass design | **Investigation and proposal only — nothing implemented or changed** | Documentation only | Entra audit log and group membership (read only); code references | N10 (D1–D5) |
| 35 | Addendum E: ownership and governance corrections R1–R6 (explicit owners at creation and enrolment; site administrators shown as such and System Account hidden; administrators have oversight, not review or certification tasks, except escalations; `SITE_COLLECTION_ADMINS` retired in UAT; no hardcoded UAT administrator); group view headings flattened; Policy Violations badge equals the page. Ownership & Recovery designed (D3); live UAT tests prepared (D4) | Implemented — Pending UAT Acceptance. **D3 design only; D4 tests prepared, none run; enforcement OFF; R7 not approved** | This change | `test_admin_oversight.py`, `test_site_admin_display.py`, `test_site_admins.py`, `test_my_workspaces.py`; `create-workspace`, `renspace-refinement`, `manage-workspace`, `workspace-governance` specs | Checklist section 20; N11, N12 |
| 36 | Next delivery decisions: D4 test identities and disposable workspaces proposed from the licence and role read-out; D3 recovery policy defaults (configurable) and the alternative route when RENORYS is unavailable; consolidated lifecycle delivery sequence with gates G0–G11; N6 kept at minimum replicas 0 | **Planning only — nothing built, run or changed** | Documentation only | Graph reads (licences, memberships, owned objects) | N11 (confirm the test proposal), N12 (O5), N13 (G1) |

### Deferred

| Capability | Status | Why | Needs |
|---|---|---|---|
| **Active ownership enforcement for private and shared Teams channels** | **Deferred to RenSpace V2** (owner's decision, 8 December 2026) | A private or shared channel has its own owners, members and SharePoint site. Reconciling the parent Team does not govern them, and RenSpace V1 does not claim that it does. V1 reads no channel's owners or members and changes none | Graph `Channel.ReadBasic.All`, `ChannelMember.Read.All` and `ChannelMember.ReadWrite.All` (a tenant consent change), a last-channel-owner rule, and a decision on whether the technical identity may own a channel. Design note: [design/renspace-ownership.md](design/renspace-ownership.md), "Teams channels" |

**Not in V1, by decision or dependency:** removing or changing site collection administrators; expanding groups that hold Full Control; inviting new guests; bulk or scheduled reconciliation.

## Separate workstreams (not features)

| Workstream | Status | Reference |
|---|---|---|
| Credential exposure: containment, environment isolation, rotation | **Blocked** on owner approval of the cutover | [security/credential-rotation-procedure.md](security/credential-rotation-procedure.md) |
| UAT deployment script that reads production secrets (finding, 7 December 2026) | **Restricted**; controlled retirement approved in principle (8 December 2026). The steps that change production RBAC or credentials await separate approval | [security/credential-rotation-procedure.md](security/credential-rotation-procedure.md), section 7 |
| Production security remediation (enforcement off in production) | **Blocked** on owner approval; read-only investigation permitted | [reports/production-security-remediation-plan.md](reports/production-security-remediation-plan.md) |

## Next phase

| Feature | Status |
|---|---|
| Workspaces V1 (formerly shown as RenSpace V1) | Implemented — Pending UAT Acceptance, on UAT (`5f72fb9`). See "RenSpace V1" above and [reports/renspace-v1-delivery-report.md](reports/renspace-v1-delivery-report.md). Not production-ready; production deployment not authorised. |

## Future backlog (optional improvements, not in this phase)

- Delta directory sync, instead of a full sync each interval.
- `tests/test_repositories.py::TestRequests::test_the_approval_stages_round_trip` still passes `admin_override`, which `addaf62` removed. This is a stale Postgres-only test.
- The local e2e database grows with each run. A reset or seed script for long-lived local databases.
- Key Vault references for all UAT and production secrets (see the rotation procedure, "Optional hardening").
