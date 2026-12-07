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
[specs/RENSPACE-V1-SPECIFICATION.md](specs/RENSPACE-V1-SPECIFICATION.md) (section 14 cut off; nothing after it received).
RenSpace is the customer-facing name of the workspace governance service. Internal identifiers
(module `workspace`, routes, tables, entitlement and role ids) are unchanged, and so is everything under SaaS Administration V1.

| Stage | Feature | Status | Commit | Automated evidence | Outstanding | Manual acceptance | Release status |
|---|---|---|---|---|---|---|---|
| 1 | RenSpace branding, palette and navigation (specification sections 2 to 4), Modern and Classic | Production Ready | `8fff5e0` | `e2e/tests/renspace.spec.ts` (group name, agreed order, landing opens from the group, deep links, palette scoped off Home and Administration); `personalised-access.spec.ts`; measured WCAG AA contrast recorded in `app/globals.css` | **Owner decision:** Administration (frozen) still says "Workspace Governance" for the service and its role names | Pending: visual acceptance of the palette and navigation in both themes | Production Ready — Pending Release Approval |
| 2 | RenSpace landing page (section 5) and capability-based navigation: Approvals, Access Reviews and Guest Access offered only to people who hold that responsibility | Production Ready | `8fff5e0` | `tests/test_renspace.py` (9 tests: own figures only, no tenant-wide counts, capabilities, counters equal the sidebar badges); `renspace.spec.ts` (cards open the right filtered page; no empty cards) | — | Pending: visual acceptance | Production Ready — Pending Release Approval |
| 2a | Guest Access page (read-only: guests on the workspaces a person owns, from stored permission scans) | Manual Acceptance Pending | `8fff5e0` | `test_renspace.py` guest tests; `renspace.spec.ts` | **Specification not received:** the Guest Access section was cut off. Built read-only from data RENORYS already holds; no guest invitation, removal or expiry | Pending: confirm scope against the full specification | Not for release until the specification section is received |
| 3 | Business and technical ownership (sections 8 and 9): configurable model, technical ownership identities, Business Owners as Microsoft 365 members for new workspaces and new Owner grants, assessment and controlled reconciliation of existing workspaces, honest "separated / not separated" statement on every workspace | In Progress: built and tested against the in-memory provider; **off by default** (`RENORYS_OWNERSHIP_MODEL=native`), so behaviour is unchanged until configured | `25da678` | `tests/test_ownership.py` (12 tests: default changes nothing; never claims enforcement without a technical owner; non-designated workspaces left alone; technical owner confirmed before any native ownership is removed; a failure part-way stops and is audited; other native owners never changed; last Business Owner still protected); `renspace.spec.ts` ownership test in both themes; enforced flow driven once through the local UI | **UAT validation against Microsoft Graph pending** (needs a technical owner identity and designated test workspaces: owner decision). Not built: ownership-change request workflow, standalone (non-group) sites, channel owners, bulk reconciliation. See [design/renspace-ownership.md](design/renspace-ownership.md) | Pending | Not for production until validated on designated UAT workspaces. No existing workspace's native owners are changed by deploying this |
| 4 | Create Workspace, Find & Request Access, My Requests, Approvals, Access Reviews under RenSpace (sections 10 to 14 as received): terminology and palette; My Requests shows Service, Submitted and Pending action; Access Reviews shows Classification and Review due (overdue in words); approval actions wrap on narrow screens | Production Ready | `e5d34a0` | `renspace.spec.ts` (columns in both themes); `find-access.spec.ts`, `my-requests.spec.ts`, `workspace-governance.spec.ts` unchanged and passing; "Ask for more information" checked at 1280, 820 and 390 px in both themes; approval counter equals the actionable cards. Engines, routing, expiry and review cycles are untouched | Section 14 is cut off after "Where supported, review:"; anything it went on to require is not built | Pending: visual acceptance | Production Ready — Pending Release Approval |

## Separate workstreams (not features)

| Workstream | Status | Reference |
|---|---|---|
| Credential exposure: containment, environment isolation, rotation | **Blocked** on owner approval of the cutover | [security/credential-rotation-procedure.md](security/credential-rotation-procedure.md) |
| Production security remediation (enforcement off in production) | **Blocked** on owner approval; read-only investigation permitted | [reports/production-security-remediation-plan.md](reports/production-security-remediation-plan.md) |

## Next phase

| Feature | Status |
|---|---|
| RenSpace V1 | In Progress: branch `feature/renspace-v1`; specification saved as [specs/RENSPACE-V1-SPECIFICATION.md](specs/RENSPACE-V1-SPECIFICATION.md) (sections 1 to 13 complete; section 14 cut off mid-sentence and nothing after it received). Stages are recorded under "RenSpace V1" below as they complete. |

## Future backlog (optional improvements, not in this phase)

- Delta directory sync, instead of a full sync each interval.
- `tests/test_repositories.py::TestRequests::test_the_approval_stages_round_trip` still passes `admin_override`, which `addaf62` removed. This is a stale Postgres-only test.
- The local e2e database grows with each run. A reset or seed script for long-lived local databases.
- Key Vault references for all UAT and production secrets (see the rotation procedure, "Optional hardening").
