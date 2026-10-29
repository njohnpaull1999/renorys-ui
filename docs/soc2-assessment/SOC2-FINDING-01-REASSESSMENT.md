# Finding 1 (R-01): workspace request approval — reassessment

**Date:** 29 October 2026. Internal readiness assessment, read-only.

## Method

- **Code review:** the approval route, the approval service and the frontend.
- **Local reproduction:** run against an in-process API with an in-memory store and the mock provisioner. Nothing reached Microsoft 365, the production API or the production database.
- **Read-only tenant checks:** Conditional Access policies, and the API app registration's assignment requirement and app roles.
- **Nothing modified or deployed.**

## Answers to the seven verification questions

### 1. Can an authenticated user without an approver role approve another user's request?

**Yes. Reproduced.**

- A verified identity with no owner, approver or admin role approved a request raised by someone else. It returned HTTP 200 and the request moved to Provisioning (local case C).
- No approver role exists to check:
  - the API app defines **no app roles**;
  - neither the route nor the service checks any role.
- **Evidence:**
  - `services/api/app/api/routes/requests.py:37-55`
  - `services/api/app/services/workspace_service.py:143-181`
  - Graph read: `appRoles: []`

### 2. Does the API authorise the action independently of the browser-supplied `decidedBy`?

**No.**

- The route runs `approver = (body.decided_by if body else None) or actor` (`requests.py:45`, and `:65` for reject).
- Server-side, the service checks only two things (`workspace_service.py:151-163`):
  - the request is awaiting approval;
  - `approver != requested_by`.
- Both checks use the browser-supplied value.

### 3. Does `decidedBy` affect only audit attribution, or the approval decision too?

**Both.**

- **Decision:** it is the identity used in the segregation-of-duties check (`workspace_service.py:158`). A requester who names someone else bypasses that check: local case A returned HTTP 200, while the same user under their own name got 409 (case B).
- **Records:** it is stored as `request.approver` (`:164`) and written as the audit `actor` (`:168-170`).
- **Notification:** it appears in the approval notification sent to the requester (`:175-179`).
- **The real identity is recorded nowhere** for this action.

### 4. Is the authenticated Entra identity independently verified at the approval endpoint?

**It is verified, then overridden.**

- In production (`AUTH_MODE=required`, verified read-only), the route's `actor` comes from a validated Entra token (`app/api/deps.py:542-578`, `app/auth.py:80-142`).
- But `body.decided_by` takes precedence over `actor` whenever it is present. The endpoint authenticates the caller and then ignores the authenticated identity for the decision and the record.

### 5. Are request-specific approver permissions enforced?

**No.**

- The policy engine **states** a rule: when the requester is the primary owner, "approval must come from the secondary owner or a governance approver" (`app/domain/policy.py:167-181`).
- The approval path never enforces it.
- No per-request approver list or role is checked, and rejection has no segregation-of-duties check at all (`workspace_service.py:184-212`; local case E: a requester rejected their own request).

### 6. Can approval trigger privileged Microsoft 365 provisioning or permission changes?

**Yes.**

- Approval sets the request to Provisioning and immediately starts the run (`_spawn`, `workspace_service.py:180,297-307`).
- With `GRAPH_ENABLED=True` (verified read-only in production), the run performs real writes using the app's tenant-wide permissions: Sites.FullControl.All and Group.ReadWrite.All. The steps (`app/services/runner.py:63-94`) are:
  - create the Microsoft 365 group and site (`create_container`), and enable a Team;
  - grant site access;
  - apply the sensitivity label;
  - provision the access group;
  - assign owners;
  - apply the template;
  - **configure guest access**;
  - apply information barriers;
  - bind retention and sharing policies.
- The workspace types gated by approval are the higher-risk ones: External Collaboration (guests, External Limited), GADD Deal Site and Five Arrows Deal Site (Confidential), and DMS (`app/domain/specs.py:177-258`).
- **Limit:** the approver can't change the request's content. That content was policy-checked when it was submitted. Approval releases a request that was meant to wait for a second person.

### 7. Is production Conditional Access enforcement evidenced?

**No. It is assumed, not evidenced.**

- A read-only Graph query of the tenant hosting the live deployment returned **0 Conditional Access policies**.
- Whether Security Defaults are on (`identitySecurityDefaultsEnforcementPolicy`) could not be read with the available permissions: **Unable to verify**.
- The API's enterprise app has `appRoleAssignmentRequired = False` and `signInAudience = AzureADMyOrg`. So **any account in the tenant, including B2B guests**, can sign in to RENORYS and approve. Guest sign-in was **not tested**; this is inferred from configuration.
- In customer-dedicated deployments, Conditional Access is the customer's control (a complementary user entity control). Its presence must be evidenced per deployment, not assumed.

## Local reproduction results

Identity was verified by overriding the signed-in-user dependency, matching what `AUTH_MODE=required` yields after token validation.

| Case | Verified caller | `decidedBy` | Result | Recorded approver and audit actor |
|---|---|---|---|---|
| A | Requester | A colleague | **200, Provisioning** | The colleague, **forged** |
| B | Requester | Requester | 409, segregation of duties | — |
| C | Unrelated user, no role | Themselves | **200, Provisioning** | Unrelated user |
| D | Unrelated user, no role | A colleague | **200, Provisioning** | The colleague, **forged** |
| E | Requester | Requester (reject) | **200, Rejected** | Requester |

**The UI path is exploitable without tampering.**
- The Approvals page appears in the menu for every user, with no role check (`components/app-shell/nav-config.ts:98`).
- It sends the signed-in user as `decidedBy` (`components/shared/governance/approvals-page.tsx:79,92`; `lib/api/client.ts:95-100`).
- So **case C needs only normal clicks**.
- Cases A and D need the caller to send their own valid token with an edited request body. That is trivial for anyone with browser developer tools.

## Root cause

1. **Identity from the browser.** The approver is taken from the request body instead of the authenticated principal. This is a design leftover from header-mode development: `decidedBy` predates Entra token validation.
2. **No authorisation model for approval.** There are no approver roles or app roles, and no per-request approver (secondary owner or governance approver) is enforced. The policy engine's stated rule is advisory only.
3. **No segregation-of-duties check on reject.**

## Realistic exploitability

| Factor | Assessment |
|---|---|
| Attacker | Any authenticated account in the customer tenant: employee, contractor, and plausibly a guest (assignment not required). It does **not** need an external attacker or stolen credentials. |
| Skill | Case C: none, using the normal UI. Cases A and D: low, an edited JSON body in browser developer tools with the user's own token. |
| Preconditions | A request awaiting approval: any gated workspace type. |
| Detection | Weak. The audit log records the forged name, and the real caller isn't recorded. Detection would need a correlation of API request logs (caller IP and time) with audit entries, and that isn't in place. |
| Effect of SSO, MFA and Conditional Access | They raise the bar for **outsiders** only. They don't stop an insider using their own legitimate session. In the hosting tenant, Conditional Access isn't configured at all. |

## Impact

- **Governance control bypass.** The second-person approval required for External Collaboration (guest-enabled), Confidential deal sites and DMS workspaces can be skipped or self-granted. Real Microsoft 365 sites, groups, owners, labels and guest access are then created by the app.
- **Integrity of records (non-repudiation).** Approver records, the audit trail and notifications can name someone who never acted. This directly undermines the evidence a SOC 2 auditor would sample for:
  - CC6.3 (access authorisation, segregation of duties);
  - CC8.1 (authorised changes);
  - CC7.2 (reliable logging).
- **Bounded data exposure.** The content of the provisioned workspace is what the requester submitted and the policy engine accepted. Approval doesn't let the attacker add owners, external domains or permissions beyond that request, and new sites start empty. The exposure is premature or unapproved creation of a correctly configured workspace, including guest access where the type allows it. It is not arbitrary access to existing data.

## Existing mitigating controls

| Control | Effect | Evidenced? |
|---|---|---|
| Entra sign-in (`AUTH_MODE=required`) | Limits callers to tenant accounts | **Yes**: live setting read, code at `deps.py:542-578` |
| Segregation of duties on approve (requester ≠ approver) | Blocks honest self-approval only | Yes, but bypassable (case A) |
| Submission-time policy check | Request content can't be widened at approval | Yes (`app/domain/policy.py`) |
| Audit record of approval | Exists, but the actor can be forged | Partial |
| MFA and Conditional Access | Reduces outsider account takeover | **No**: 0 CA policies; Security Defaults unable to verify |
| App assignment (only assigned users) | Would limit who can sign in | **No**: `appRoleAssignmentRequired=False` |

## Residual risk rating

**High.** Previously rated Critical.

| Factor | Score |
|---|---|
| Likelihood | 4/5: any insider can do it, case C through the normal UI |
| Impact | 4/5: real Microsoft 365 provisioning bypasses a governance gate, and audit integrity is broken. Data exposure is bounded because the content is pre-validated and sites start empty |
| Score | 16 |

**Why High and not Critical:**
- It needs an authenticated tenant account.
- It can't widen the requested permissions.
- It doesn't expose existing data.

**This rating does not rely on SSO, MFA or Conditional Access.** Conditional Access isn't evidenced in the hosting tenant, and these controls don't address insider misuse.

**When to treat it as Critical:**
- if guest sign-in is confirmed in a customer tenant;
- if approval-gated types later carry broader permission changes (e.g. adding external domains at approval);
- **for SOC 2 reporting** of the segregation-of-duties control. An auditor would report this as a control design deficiency regardless of its technical severity, because the system of record can name an approver who never acted.

## Recommended remediation

| # | Action | Effort |
|---|---|---|
| 1 | Use the authenticated identity only: `approver = actor`. Remove `decided_by` from `DecisionBody`, or reject it when it differs from `actor` (HTTP 400). Update `approveRequest`/`rejectRequest` in `lib/api/client.ts` to stop sending it. | 0.5 d |
| 2 | Approver authorisation. Define Entra app roles (e.g. `Workspace.Approver`, `Governance.Admin`). Enforce the stated rule server-side: the approver must be the request's secondary owner, or hold the approver or admin role. | 1.5–2 d |
| 3 | Segregation of duties on reject, the same as approve. Optionally let the requester **withdraw** their own request as a separate, distinctly audited action. | 0.25 d |
| 4 | Audit integrity: record the authenticated Entra object id (`actor_id`) and UPN from the token on every decision. | 0.5 d |
| 5 | Show the Approvals page only to approvers, and hide approve and reject on the user's own requests. This is defence in depth; the server remains the control. | 0.5 d |
| 6 | Tests: regression tests for cases A–E, which must fail after the fix. | 0.5 d |
| 7 | Tenant configuration (customer-side, CUEC): set `appRoleAssignmentRequired=True` and assign users or groups; Conditional Access (MFA, compliant device) for the RENORYS app; block or explicitly decide on guest access. Evidence these per deployment. | Customer |
| 8 | Look back: review existing approval audit entries for approvals where the approver could not have acted. This means correlating with API request logs, which only cover the Log Analytics retention period (30 days). | 0.5 d |

**Total engineering:** about 4–5 days. Items 1, 3 and 6 (about 1.25 d) close the forgery itself, and item 2 closes the missing authorisation.

---

# Remediation: production-ready workspace approval

**Status:**

| Item | Status |
|---|---|
| Code implementation | **Complete.** All automated tests pass |
| Merge | Not merged. On branch `feature/workspace-approval` |
| Deployment | Not deployed |
| SOC 2 control | **Not yet operationally effective.** It needs a production deployment, plus operating evidence collected over the observation period |

## Control description

**CC6.3 / CC8.1 — Workspace request approval.**

1. **Stages are fixed at submission.** When a workspace request needs approval, RENORYS records who raised it and which approvals are required:
   - **Requester:** the Entra UPN and object id from the validated token.
   - **Owner stage:** goes to the secondary owner by default.
     - If the requester is the secondary owner, it goes to the primary owner.
     - If the requester is every named owner, it goes to governance administrators.
   - **Governance stage:** added for the templates listed in `GOVERNANCE_APPROVAL_TYPES`. By default these are External Collaboration, GADD Deal Site, Five Arrows Deal Site and DMS Workspace.
2. **Only the right person may decide.** A stage can be approved or rejected only by its designated approver, or by an explicitly listed governance administrator:
   - administrators always decide governance stages;
   - administrators decide owner stages only when `APPROVAL_ADMIN_OVERRIDE` allows it.
3. **Approvals must be independent.** The requester can't decide any stage, and one person can't give two required approvals.
4. **The server decides who is acting.** The acting identity comes only from the server-validated Entra token (UPN, object id, tenant id). The API refuses any browser-supplied `decidedBy` that differs from the signed-in user (HTTP 400), and the server checks permission (HTTP 403 when refused).
5. **Provisioning starts once.** Microsoft 365 provisioning starts only when every required approval is recorded. An atomic status transition guarantees a single start per request.
6. **Every decision is audited**, including refused attempts. Each audit record carries the verified approver identity, decision, stage, timestamp and request id, and the provisioning outcome is audited against the same request.
7. **Approvers are told by email.**
   - The designated approver, or the governance administrators for a governance stage, receives an email.
   - The named owners are informed.
   - The email link opens the RENORYS Approvals page and needs normal Entra sign-in. The link carries no token or approval right.

## Implementation evidence (branch `feature/workspace-approval`)

| Requirement | Implementation |
|---|---|
| 1. Requester, primary and secondary owners from Entra | Requester UPN and object id from the token (`app/api/routes/workspaces.py`, `current_caller`). Owner object ids are resolved through the directory (`workspace_service._owner_ids`; Microsoft Graph when configured). Without a resolved id, matching is by the UPN from the approver's own validated token |
| 2. Secondary owner as the default approver; template policy | `app/domain/approval.py` `build()`; `GOVERNANCE_APPROVAL_TYPES` (`app/config.py`) |
| 3. Email to the approver and owners | `workspace_service._ask_for_decision`, `_tell_owners_pending`; the existing notification service and mailer |
| 4. Email link needs normal authentication | The link is `APP_URL/?view=approvals` (`notification_service._email`), with no token. Approve and reject require sign-in (`AUTH_MODE=required`) |
| 5. Only the designated approver or an authorised admin | `approval.may_decide()`, enforced in `workspace_service._decide()`. An empty admin list grants nobody (fail closed) |
| 6. Additional governance approval for sensitive templates | Governance stage (`approval.GOVERNANCE`), configurable by `GOVERNANCE_APPROVAL_TYPES` |
| 7. Requester can't satisfy their own approval | `_is_requester` (object id or UPN). Owner-stage fallback. `_decided_earlier` stops one person giving two approvals |
| 8. Identity from the validated token (tenant and object id) | `app/api/deps.py` `current_caller()` returns the `Actor` (UPN, `oid`, `tid`, `verified=True`) from `app/auth.py` |
| 9. Browser `decidedBy` ignored for security decisions | `DecisionBody.decided_by` is optional. `routes/requests.py` `_refuse_other_identity()` returns 400 on any mismatch. The frontend no longer sends it (`lib/api/client.ts`) |
| 10. Permission checked by the API | `routes/requests.py` maps `NotPermitted` to 403. The UI shows the API's `canDecide` only |
| 11. Pending approvals shown only to relevant users | `governance_service.approvals()` and `_involved()`: requester, owners, designated approvers and deciders. Administrators see all |
| 12. Provisioning only after all approvals | `_decide()` starts it only when `state.complete` |
| 13. No duplicate decisions or provisioning | Per-request lock, plus `requests.transition(AWAITING → PROVISIONING)` compare-and-set (memory, and Postgres `update … where status = … returning`) |
| 14. Verified audit trail | Audit `actor` is the verified UPN. Detail carries the object id, tenant, verification source, stage, decision and request id. Refused attempts are audited. Provisioning outcome is audited (`_execute`) |
| Storage | Migration `alembic/versions/0022_request_approval.py`: one nullable `approval jsonb` column, additive and idempotent |
| Frontend | `components/shared/governance/approvals-page.tsx`: approval stages shown, no `decidedBy` |

## Automated test results

- **Backend suite:** `services/api` `pytest`: **892 passed, 22 skipped** (2026-10-29, branch `feature/workspace-approval`).
  - 25 of those are new tests in `tests/test_workspace_approval.py`.
  - 4 existing tests were updated to the new rules: self-approval now returns 403; approvals are visible only to involved people; the owner stage notifies only its designated approver.
  - The 22 skipped tests need a Postgres database. They were not run locally because Docker isn't running. The CI end-to-end job runs migrations and the approval flow on Postgres.
- **Frontend:** `tsc --noEmit` clean. The design-system check shows only the 2 known `restore-jobs.tsx` violations. The end-to-end specs are updated for the two-stage approval.
- **Lint:** ruff on the changed files adds no new findings other than FastAPI's standard `Depends(...)` pattern (B008), which the codebase already uses throughout.
- **Original reproduction** (cases A–E from the reassessment), re-run against the fix:
  - forged approver: **400**;
  - self-approval: **403**;
  - self-rejection: **403**.

## Approval and authorisation test matrix (`tests/test_workspace_approval.py`)

| Scenario | Expected | Test | Result |
|---|---|---|---|
| Designated approver (secondary owner) approves | Provisioning starts once; workspace completed | `test_designated_approver_approves_and_provisioning_runs` | Pass |
| Ordinary user approves | Refused (403); still awaiting | `test_ordinary_user_cannot_approve`, `ApiContract.test_ordinary_user_gets_403` | Pass |
| Requester approves own request | Refused (403) | `test_requester_cannot_approve_own_request`, `ApiContract.test_requester_gets_403` | Pass |
| Requester is the secondary owner | Approval falls to the primary owner; requester refused | `test_requester_who_is_the_secondary_owner_cannot_be_the_approver` | Pass |
| Requester under another UPN, same object id | Refused | `test_requester_matched_by_object_id_even_with_another_upn` | Pass |
| Browser identity spoofing (`decidedBy` ≠ caller) | 400 | `ApiContract.test_browser_identity_spoofing_is_rejected` | Pass |
| Unauthorised reject (ordinary user, requester) | Refused | `test_unauthorised_user_cannot_reject` | Pass |
| Designated approver rejects | Rejected | `test_designated_approver_can_reject` | Pass |
| Governance admin decides owner stage (override on) | Allowed | `test_governance_admin_may_decide_when_policy_permits` | Pass |
| Governance admin, override off | Refused | `test_governance_admin_cannot_decide_owner_stage_when_policy_forbids` | Pass |
| Empty admin list | Nobody is admin | `test_empty_admin_list_grants_nobody` | Pass |
| Sensitive template needs governance approval | Waits after the owner; the owner can't give the second approval; an admin completes it | `test_additional_governance_approval_is_required` | Pass |
| One admin can't give both approvals | Refused; a second admin completes it | `test_one_admin_cannot_give_both_approvals` | Pass |
| Admins asked only when the governance stage is reached | Notified after the owner approves | `test_governance_administrators_are_asked_once_the_owner_has_approved` | Pass |
| Email to the intended corporate address, plain link | Approver emailed; link has no token | `test_email_goes_to_the_designated_approver_with_a_plain_link` | Pass |
| Email link doesn't bypass authentication | 401 without a token (`AUTH_MODE=required`) | `ApiContract.test_email_link_does_not_bypass_authentication` | Pass |
| Provisioning only after valid approval | No start while waiting | `test_designated_approver_approves…`, `test_additional_governance_approval…` | Pass |
| Concurrent decisions | One succeeds, the others get 409; one provisioning | `test_concurrent_decisions_provision_once` | Pass |
| Repeat decision after approval | 409; no second provisioning | `test_repeat_decision_after_approval_is_refused` | Pass |
| Atomic transition | Second claim fails | `test_status_transition_is_atomic` | Pass |
| Audit has the authenticated actor | UPN, object id, tenant, "Entra token", stage, request id; outcome audited | `test_audit_records_the_authenticated_actor` | Pass |
| Refused attempts audited | Actor and object id recorded | `test_refused_attempts_are_audited` | Pass |
| Requests saved before this change | Get stages on first decision; rules apply | `test_request_saved_before_approvals_gets_stages_on_decision` | Pass |
| Approvals list shows only involved people | Ordinary user sees none; requester can't decide | `ApiContract.test_pending_approvals_are_shown_only_to_involved_people` | Pass |

## Sample audit evidence

Local run: in-memory store, mock Microsoft 365 provisioning, illustrative identities and object ids.

| Time (UTC) | Actor | Action | Detail |
|---|---|---|---|
| 2026-10-29 13:05:22 | eleanor.vance@… | submitted a request to create | GADD Deal Site · Awaiting Approval |
| 2026-10-29 13:05:22 | any.staff.member@… | was refused a decision on | Only amara.okafor@… can decide the secondary owner approval. (… · object id 3333… · tenant 0000…aa · Entra token) |
| 2026-10-29 13:05:22 | amara.okafor@… | approved the request to create | Secondary owner approval · approved by amara.okafor@… · object id 2222… · tenant 0000…aa · Entra token · request req-17c1e3a90a64 · waiting for the next approval |
| 2026-10-29 13:05:22 | gov.admin@… | approved the request to create | Governance approval · approved by gov.admin@… · object id 4444… · tenant 0000…aa · Entra token · request req-17c1e3a90a64 · all required approvals complete; provisioning started |
| 2026-10-29 13:05:22 | gov.admin@… | created workspace | GADD Deal Site · Confidential · access group provisioned |

**Emails sent** (mock mailer):
- amara.okafor: approval needed;
- gov.admin: governance approval needed;
- eleanor.vance: decision.

## Remaining limitations

1. **Not deployed.** Production still runs the old code until the branch is merged and deployed. The control can be called operationally effective only after deployment and evidence collected over the observation period.
2. **Postgres not tested locally.** The new column, the read path and the atomic transition were reviewed by hand, and will be exercised by CI (migrations plus end-to-end flow on Postgres) when the branch runs there.
3. **Multiple replicas.** The per-request lock is in-process. With more than one API replica, two *different-stage* decisions racing at the same instant could lose one decision record (last write wins), which then has to be decided again. Duplicate provisioning is still prevented by the database compare-and-set. The API runs as one replica today.
4. **Owner object ids.** These are resolved best-effort through the directory. When unresolved (seed directory, Graph lookup failure), the approver is matched by the UPN from their own validated token.
5. **Other request endpoints.** `GET /requests` and `GET /requests/{id}` still return any request to any signed-in user (metadata only). Only the Approvals view is scoped. This is a follow-up (R-06).
6. **The general fail-open admin check is unchanged** for other features (`app_settings_service.can_change`, R-03). Approval uses its own fail-closed check.
7. **Old requests and stale audit data.** Requests already awaiting approval in production get their stages at their first decision after deployment, under the new rules. Past approvals keep their old (unverified) audit records. The look-back (remediation item 8) still applies.
8. **Development tenant has no Conditional Access.** Its Conditional Access policy count is 0, so MFA, device and Conditional Access enforcement is **not** demonstrated in this environment. No simulated test is offered as proof of Conditional Access.
9. **A refused user learns the approver's name.** The refusal message names the designated approver. This is minor; the requester and owners already see it.

## Customer Conditional Access and identity responsibilities (deployment checklist)

RENORYS uses Microsoft Entra ID for all sign-in and does not implement its own MFA or Conditional Access. It works with customer-enforced MFA, Conditional Access and compliant or hybrid-joined device requirements, because the policies apply at Entra sign-in, before RENORYS receives a token.

| # | Customer action | Evidence to keep |
|---|---|---|
| 1 | Set `AUTH_MODE=required` on the RENORYS API | App setting export |
| 2 | Set `GOVERNANCE_ADMINS` to named governance administrators; review it quarterly | Setting export; review record |
| 3 | Set `GOVERNANCE_APPROVAL_TYPES` to the templates needing governance approval (default: the sensitive four) | Setting export |
| 4 | Enterprise app "RENORYS API": set **Assignment required = Yes** and assign the approved users or groups | Entra enterprise app export |
| 5 | Conditional Access policy targeting the RENORYS app(s): require MFA | CA policy export; sign-in logs showing MFA |
| 6 | Conditional Access: require a compliant or hybrid-joined device, as the customer standard requires | CA policy export; sign-in logs |
| 7 | Decide on guests: block guest sign-in to RENORYS, or explicitly allow named guests | CA policy or assignment export |
| 8 | Set `APP_URL` to the RENORYS URL so approval emails link to the sign-in-protected page; configure the notification mailbox, with Mail.Send restricted by an Exchange application access policy | Settings; access policy export |
| 9 | Retain Entra sign-in logs and the RENORYS audit trail for the observation period | Log retention settings |

## Rollback

The change is additive and reversible.

1. **Code.** Redeploy the previous release, i.e. the `master` commit before the merge. The API then ignores the `approval` column.
2. **Database (optional).** Leave column 0022 in place; it's harmless to the old code. To remove it, run `alembic downgrade 0021`, which drops only `provisioning_requests.approval`.
3. **Configuration.** No production settings are required by this change.
   - `GOVERNANCE_APPROVAL_TYPES` and `APPROVAL_ADMIN_OVERRIDE` have defaults.
   - To disable the governance stage without a rollback, set `GOVERNANCE_APPROVAL_TYPES=none`.
4. **In-flight requests.**
   - Requests approved under the new code continue provisioning normally after a rollback.
   - Requests awaiting a second (governance) approval at rollback time revert to single-approval handling under the old code. Review them manually.
5. **CI.** The `e2e.yml` change only adds `GOVERNANCE_ADMINS` to the test container. Revert it together with the code.
