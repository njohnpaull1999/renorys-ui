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
