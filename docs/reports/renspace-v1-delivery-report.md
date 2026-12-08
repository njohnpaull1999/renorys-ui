# RenSpace V1: consolidated delivery report

**Date:** 8 December 2026 (Part 3); 7 December 2026 (Part 2) · **Branch:** `feature/renspace-v1` (not merged, not pushed) · **UAT version:** `452b842`

**Status: Implemented — Pending UAT Acceptance.** Nothing in this report is production-ready.
Production was not changed, and production deployment is not authorised.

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
