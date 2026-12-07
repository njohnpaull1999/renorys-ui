# RenSpace V1: consolidated delivery report

**Date:** 7 December 2026 · **Branch:** `feature/renspace-v1` (not merged, not pushed) · **UAT version:** `4c3cff3`

**Status: Implemented — Pending UAT Acceptance.** Nothing in this report is production-ready.
Production was not changed, and production deployment is not authorised.

## 1. Summary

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
