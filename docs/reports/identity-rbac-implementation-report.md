# Phase 7 implementation report: enterprise RBAC, identity and licence administration

**Branch:** `feature/licensing-entitlements`. It is committed locally only: nothing has been pushed, merged or deployed, and production enforcement is not switched on.

**Date:** 4 December 2026.

Operational detail is in [`docs/design/licensing-operations.md`](../design/licensing-operations.md), section 8. Screenshots are in [`identity-rbac/`](identity-rbac/). Every screenshot exists in both themes, `modern-*` and `classic-*`.

## 1. What was built

### The access hierarchy

Phase 7 extends the Phase 1–6 licensing engine; it does not replace it. Access is decided in this order:

commercial licence → licensed module → RBAC role → user or group assignment → resource scope → effective permissions → resource rules

- **Under REN-IT's control:** the licence (modules, seats, expiry) and the platform administrators named in the deployment.
- **Never bypassed by roles:** licensing, seats, Microsoft 365 permissions, owner approval and governance workflows.

### Deliverables

| Deliverable | Where | Screenshot |
|---|---|---|
| Identity, Roles & Licensing, with eight sections: Overview, Users, Groups, Roles, Role Assignments, Licences & Consumption, Effective Permissions and Audit History | Administration (renamed from "Licensing & Entitlements", same page id); `components/shared/governance/identity-page.tsx`, `identity-parts.tsx` | 01–10 |
| Entra user directory | Users tab | 02 |
| Entra groups | Groups tab, group sheet | 06 |
| User details panel | Right-hand sheet | 03, 04 |
| Built-in roles (27, version `2026.12.1`, protected, cloneable) | `services/api/app/domain/rbac.py` | 07 |
| Custom roles | Role editor; `rbac_service` | 07 |
| Permission catalogue (44 operations) | `rbac.CATALOGUE`; every module route mapped in `app/api/operation_permissions.py` | — |
| Assignment dialog | Assign role | 05 |
| Resource scopes | Assignment dialog, Explain Access | 03, 04 |
| Separation of duties and delegation | `rbac_service` | 11, 12 |
| Licence integration | Licence impact preview; Licences & Consumption → Eligibility & Seats | 05, 09 |
| Permission-driven UI | Navigation, Migration, plan approval, Identity actions | 12–14 |
| Migration of Phase 1–6 entitlements | `rbac_service.migrate_legacy`; Overview → Migration report | 01 |

Detail behind the deliverables:

- **Entra user directory (Users tab):**
  - Columns: display name, UPN, email, department, job title, account type, status, assigned roles, inherited roles, licensed modules, consumption and last synced.
  - Search, plus filters for department, status, account type, role, module and "no role".
  - Bulk assignment, CSV export (audited) and a directory refresh.
  - Paging and search run on the server (keyset pagination; trigram indexes in migration `0024`).
  - People are identified by object id. Guests and service accounts are labelled.
- **Entra groups (Groups tab):**
  - Search; roles per group; enabled member count with nested groups included.
  - A group sheet showing nested groups, members, overlaps and per-assignment removal.
  - Groups are never created or modified.
- **User details panel (right-hand sheet):** tabs for Overview with Explain Access, Assigned Roles, Effective Permissions, Licensed Modules, Group Membership and Assignment History.
- **Custom roles:**
  - Create, clone, edit (version-checked), disable, delete, reassign, view assignees, audit.
  - Platform-administration permissions are refused.
  - A role can't be deleted while assigned.
- **Assignment dialog:**
  - Role; several users and groups; scope; start and end; justification.
  - Live licence impact and the approval requirement.
- **Resource scopes:** tenant, own resources, division, workspace, migration project, archive job, storage account or container, and environment.
- **Separation of duties and delegation:**
  - Root, deployment and delegated authority.
  - Two-person approval for high-privilege assignments.
  - No self-assignment, directly or through a group.
- **Licence integration:**
  - One seat per person per module.
  - Eligibility is shown separately from allocation.
  - Platform-only roles take no seat.
- **Permission-driven UI:**
  - The navigation offers Identity only to people holding `platform.identity.view`.
  - File share migration is shown only to tenant-wide Migration Engineers and Administrators.
  - Plan approval is shown only to holders of `migration.approve`.
  - Identity actions follow authority: approval is hidden on your own requests.
  - Blob storage choice already followed `archive.blobmove.configure`.
- **Migration of Phase 1–6 entitlements:**
  - Idempotent, with no widening and the same group ids.
  - Expiry carries over; disabled becomes suspended.
  - Anything unmappable is flagged for review.
  - The legacy API writes through.

## 2. How the key rules are enforced (server-side)

- **Every module route needs a mapped permission.**
  - An unmapped route answers 403, and a test keeps the map complete in both directions.
  - Resource handlers check the permission's scope against the resource, using `authz.permitted`, in place of the old module-wide `module_admin`.
- **Grants are never merged across scopes.** A Finance Migration Engineer who is also an IT Migration Reviewer can execute Finance migrations only; Explain Access shows the failing "Resource scope" layer (screenshot 04).
- **Delegated administrators:**
  - They act only within their scopes.
  - They can't assign Licensing Administrator or any role carrying platform administration.
  - A privileged role, or any module role tenant-wide, becomes *pending*. A different administrator must decide it: not the requester, and not the person or a member of the group concerned.
- **Custom roles can't escalate privilege:**
  - Reserved permissions are refused.
  - Privileged permissions can't be added to an already-assigned role.
- **Accounts:** disabled accounts can't be assigned. Guests and service accounts need the eligibility policy, which only deployment administrators change.
- **Break-glass** still never grants an unlicensed module.

## 3. Test results

| Suite | Result |
|---|---|
| API (pytest) | **1,109 passed, 26 skipped.** The skipped tests need the optional Postgres URL. Includes the new `tests/test_rbac.py`, with 39 tests covering the specification's scenarios. |
| Postgres directory parity (`tests/test_directory_pg.py`) against a throwaway `postgres:16` | Passed. Migration `0024` upgrade → downgrade → upgrade passed. |
| Phase 1–6 licensing, seat and security tests | All passed unchanged, running through RBAC. |
| TypeScript (`tsc --noEmit`) | Clean. |
| Playwright, local, Modern | 17 passed and 2 skipped, including the new `identity.spec.ts`. One failure, `diagnostics.spec.ts` "durable storage", is environmental: it expects a Postgres-backed API, and the local API runs in memory. |

The scenarios covered by `tests/test_rbac.py`:

- **Assignment:**
  - direct and group assignment;
  - nested-group inheritance;
  - several roles in one module consuming one seat;
  - no seat left for the next person;
  - platform-only roles taking no seat;
  - removing a direct assignment while an inherited one remains;
  - duplicates refused.
- **Roles and scopes:**
  - custom role lifecycle (unknown and reserved permissions refused; built-ins immutable; clone; stale version refused; disabled grants nothing; reassign then delete);
  - Finance engineer vs Technology reviewer;
  - temporary, expired, scheduled, suspended, pending and rejected assignments.
- **Accounts:** disabled, guest and service accounts and the eligibility policy.
- **Delegation:** within scope, outside scope, tenant-wide, Licensing Administrator, RBAC Administrator, self, self through a group, approval by the requester, and rejection without a reason.
- **Duty separation:** requester vs engineer vs administrator; Blob Move Operator vs Archive Administrator; Agent Administrator vs Approver.
- **Legacy migration:** idempotent, write-through, suspended, expiry, Copilot note, unmappable flagged.
- **Coverage and the identity API:**
  - operation-map completeness;
  - licence-impact preview for groups;
  - directory paging and filters, and export;
  - Explain Access;
  - the identity API refused (403) to non-administrators and read-only for Auditors.
- **Enforcement:** with enforcement on, module routes follow role permissions (a Reviewer can't create a migration).

## 4. Microsoft API permissions

**No new permission and no admin consent.** The directory reads Graph `/users` and `/groups?$filter=securityEnabled eq true` with `User.Read.All` and `Group.Read.All`, which the API's app registration already holds. Nothing is written to Entra ID. No tenant policy, Conditional Access, MFA, business user or business group was changed.

## 5. Known limitations

- **Business unit:** the tenant data has no business-unit attribute, so the *division* scope is used.
- **Service accounts** are recognised by heuristic (employee type and UPN prefix).
- **Directory refresh** is a full sync started on demand or on first use. Delta sync is not implemented.
- **Postgres without Graph:** with Postgres and Graph disabled (a development setup), the directory fills on the first Refresh directory.
- **No "assigned resources" scope:** use the workspace, migration, archive-job, storage or environment scopes.
- **Agent Governance:** pricing stays platform-only, and owners and sponsors still govern their own agents.
- **Live CloudAventa verification is still to do:** real nested groups, delegated approvals across two sign-ins, and Postgres plus Graph sync at tenant scale. See the design document, section 7.
- **Production release blockers** (unchanged from Phases 2–6):
  - the REN-IT production signing key;
  - `RENORYS_LICENCE_MODE=commercial` per customer;
  - seat-policy commercial decisions.

## 6. Commits (local)

| Commit | Summary |
|---|---|
| `c54df7b` | Phase 7 stage 1: RBAC engine, Entra directory index (migration 0024), identity API, scoped resource checks, tests. |
| *(this commit)* | Phase 7 stage 2: the Identity, Roles & Licensing UI in both themes; permission-driven controls; the e2e spec; documentation; this report and 28 screenshots. |
