# Ownership & Recovery: technical ownership, emergency recovery and approvals (D3)

Status: **design only.** D3 was approved in principle on 12 December 2026. The initial policy defaults were set on
13 December 2026 (section 7); they are **configurable policies, not hardcoded values**. Nothing here is built,
configured or enforced, and no recovery identity is activated.
Technical ownership enforcement stays **OFF** (`RENORYS_OWNERSHIP_MODEL=native`). Before any build, D3 needs:
- the open items in section 6 resolved;
- the live checks in [the UAT live test plan](uat-live-ownership-tests.md) approved and run.

Related:
- [renspace-ownership.md](renspace-ownership.md): the business and technical ownership model, plus the Microsoft 365 constraints. This document doesn't repeat them.
- [full-control-investigation-and-break-glass.md](full-control-investigation-and-break-glass.md) §7: the first break-glass proposal. This document supersedes it where the two differ.

## 1. Three kinds of access, kept apart

| | Business Owner | Protected technical owner | Emergency recovery account |
|---|---|---|---|
| What it is | The people accountable for the workspace (primary and secondary) | A non-personal identity that holds the native Microsoft 365 ownership the platform requires | A customer-designated person or account that can be given access temporarily when governance can't work |
| How it's chosen | Explicitly, at creation or enrolment (R1, R4), and changed only by an approved ownership change request | By the customer's administrator, in Ownership & Recovery | By the customer's administrator, in Ownership & Recovery |
| Duration | Standing | Standing, on every governed workspace once enforcement is on | **Temporary**: granted per incident and removed when it expires |
| Native access | Member: Edit through the Members group (business model). Owner only in the native model | Group owner, and through that the site's owners claim and Team owner | None standing. While a recovery is active: what the recovery grants, and nothing more |
| Reviews, recertification, approvals | Yes | **Never**: listed as a technical identity, not as a person who reviews | **Never** |
| Can be a Business Owner, reviewer or approver | — | No: refused by the pickers and by the server | No: refused by the pickers and by the server |

**Application automation** is a fourth thing, also kept apart: RENORYS's own app registration (certificate,
app-only) makes every Microsoft 365 change. It is never named as an owner, never signs in as a person, is never
eligible for any governance role, and is not a recovery route (recovery needs a named, approved, time-bound
person).

Governance administrators are not part of this table. They have oversight: they see everything and resolve
escalated reviews (R5). They hold no native access because they are administrators, they aren't automatically
recovery accounts, and Cloud Aventa is not designated as one (D5).

## 2. Permanent technical ownership requirements (both Business Owners are Members)

Microsoft 365 must always have an owner, even when both Business Owners are only Members.

| Platform | What must hold | How the technical owner provides it | Status |
|---|---|---|---|
| **Microsoft 365 group** | At least one owner. Graph refuses to remove the last one | The technical owner is a group owner, added *before* any Business Owner is moved to Member | Group owner calls are proven app-only (Addendum D, Entra audit log). Order: renspace-ownership.md, constraint 2 |
| **Group-connected SharePoint site** | The site's owners come from the group's owners claim. The site also has a primary site collection administrator | Through the group owners claim. No separate site collection administrator is needed | **Verify in UAT** (T7): with both Business Owners as Members, the site still shows a working owners claim and site administration still works |
| **Standalone SharePoint site** (no group) | A primary site collection administrator, which must be a user | The technical owner is the primary administrator, or a secondary one with the platform's administrator as primary. Business Owners are in the site's Members group | **Verify in UAT** (T8): whether the primary administrator can be the technical owner without a licence |
| **Team** | A Team owner is a group owner; Teams expects the owner to be a member too | The technical owner is both owner and member | **Verify in UAT** (T7): the Team works and shows correctly when its only owner is the technical owner without a Teams licence (renspace-ownership.md, constraint 6) |
| **Private and shared channels** | Their own membership and owners | **Not covered** (RenSpace V1, deferred to V2) | Stated limitation |
| **Group expiration and owner notifications** | Microsoft sends these to group owners | They go to the technical owner. RENORYS forwards expiry and renewal to the Business Owners | **Verify in UAT** (renspace-ownership.md, constraint 5) |

**Protected** means RENORYS:
- never shows the technical owner as a revocable row (it is `TECHNICAL_OWNER`, which can't be revoked, as built in Addendum C);
- refuses to remove it through the access panel or an ownership change;
- alerts if Microsoft 365 shows it missing.

A missing technical owner is a reconciliation finding, not something RENORYS repairs silently. Recreating one
is a live change, and it goes through reconciliation with approval.

Requirements for the account itself: renspace-ownership.md, "The technical ownership identity". It is a member
account, not a guest. It has no admin roles, no stored password and no interactive sign-in. For scale, use more
than one identity if the Entra ownership limits are reached.

## 3. Protected technical ownership vs temporary emergency access

| | Protected technical ownership | Emergency recovery |
|---|---|---|
| Purpose | Keep Microsoft 365 valid. Nobody uses it to work in the workspace | Let a person restore governance when there is no valid Business Owner, or when the normal route can't run |
| Signs in | No. RENORYS acts through its own application identity | Yes, as the recovery account, and only during an active recovery |
| Standing permission | Yes: native group ownership | **None** |
| Trigger | Always present (when enforcement is on) | Only these RENORYS conditions: no valid Business Owner remains, or an ownership change has no eligible approver |
| End | Never; changed only by reconciliation | When the recovery expires (policy: default 4 h, at most 24 h), or earlier when done. RENORYS removes exactly what it granted and verifies the removal |
| Outcome | — | New Business Owners are appointed **through an ownership change request**. Recovery restores governance; it doesn't replace it |

The grant and removal calls are the ones in full-control-investigation-and-break-glass.md §7:
- SharePoint: `ensureuser`, then `IsSiteAdmin`.
- Group and Team: `owners/$ref`.

RENORYS's application identity makes them, and they are audited against the recovery record.

## 4. An approval process that can't deadlock

The risk: recovery is needed exactly when the people who would normally approve are gone.

1. **Two approvers, from a pool independent of the workspace.**
   - Approvers are the customer's Service Administrators plus a named security contact or their authorised
     deputy. Policy (section 7): two independent approvers, and the security contact or deputy is involved in
     every recovery, either as one of the two approvers or, if the policy says so, by being told and able to
     object before the grant.
   - Business Owners and reviewers of the affected workspace aren't in the pool, because they are the ones who are missing.
   - The person requesting can't approve their own request.
2. **The configuration is refused if it can't work.** Ownership & Recovery won't save unless:
   - at least one recovery account exists, is enabled and is eligible (two are recommended; with one, the page
     says so as a warning);
   - at least two eligible, independent approvers exist who aren't a recovery account;
   - a security contact, or an authorised deputy, is named.

   Both conditions are checked daily, and a failure is shown and alerted ("recovery is not currently possible
   because…"). This is how a deadlock is found before an incident instead of during one.
3. **Escalation instead of waiting forever.**
   - If the request isn't fully approved within the escalation window (policy default **1 hour**), it goes to
     the whole approver pool, the security contact and their deputy.
   - It is never auto-approved: an unattended approval would defeat the control.
4. **A controlled path outside RENORYS always exists** (section 8).
   - Global, SharePoint and Teams administrators can still change ownership in Microsoft 365
     (renspace-ownership.md, constraint 4).
   - RENORYS is never the only route, so a RENORYS outage or an empty approver pool can't lock a workspace
     permanently.
   - That tenant route is the customer's own break-glass, separate from RENORYS recovery accounts. Don't reuse
     tenant Global Administrator break-glass accounts as recovery accounts.
5. **One approval per incident.** An approval covers one workspace, one account, the listed grants and the
   duration. Extending it is a new request.

## 5. Eligibility rules, enforced in one place

Today the eligibility rules are spread across the code. They become one server-side check, applied at
creation, enrolment, ownership change, delegated approver assignment and reviewer assignment:

- **Can't be a Business Owner, reviewer or approver:** recovery accounts, technical owner identities, and
  RENORYS automation identities.
- **Governance administrators:**
  - can be Business Owners or reviewers only when explicitly chosen, like anyone else;
  - otherwise have oversight only;
  - sign off only escalated reviews (R5, built).
- **Site collection administrators and Microsoft 365 group owners:**
  - are never made Business Owners automatically (R1 and R4, built);
  - are shown only as suggestions at enrolment.

The pickers hide ineligible people, but the server is what enforces the rule.

## 6. Open items before the build

| # | Item | How it's resolved |
|---|---|---|
| O1 | Group-connected site and Team behaviour when the only owner is the technical owner | Live test T7 (approval needed) |
| O2 | Standalone site: technical owner as primary site collection administrator | Live test T8 (approval needed) |
| O3 | SharePoint's handling of removing a site administrator's library-root permission (R3) | Live test T9 (approval needed). Until then the panel shows it as not revocable |
| ~~O4~~ | Escalation window, durations, number of recovery accounts | **Decided 13 December 2026** as configurable defaults: 1 h escalation, 4 h default, 24 h maximum, two accounts recommended (section 7) |
| O5 | Whether the security contact or deputy must be one of the two approvers, or only told with a right to object | Policy setting (section 7); its default is proposed as "one of the two approvers". Please confirm |
| O6 | Where the setting lives in RBAC: today `GOVERNANCE_ADMINS`; later the Service Administrator role | Decide with the RBAC enforcement work. Enforcement stays off this phase |
| O7 | Entra limits on how many objects one identity can own | Confirm with Microsoft before a tenant-wide rollout |

## 7. Policy settings and their defaults (configurable)

Held as one versioned, audited policy record in Administration → Ownership & Recovery (the D11 lifecycle policy
model; see [lifecycle-delivery-sequence.md](lifecycle-delivery-sequence.md)). Each change records who, when, the
old and new value and the reason. A change applies to new requests; one in progress keeps the policy it started
under.

| Policy | Default (13 December 2026) | Allowed | Notes |
|---|---|---|---|
| Business Owners per workspace | Two named (primary and secondary) | 2 (fixed lower bound); more by ownership change | Already enforced at creation and enrolment (R1, R4) |
| Emergency recovery accounts | Two recommended | 1 to 3, chosen by the customer from the directory | One is allowed with a standing warning. Each account is checked on save and daily |
| Escalation window | 1 hour | 15 minutes to 24 hours | Escalation widens who is asked. It **never approves** |
| Default recovery duration | 4 hours | ≤ maximum | |
| Maximum recovery duration | 24 hours | 1 to 24 hours | A longer need is a new request |
| Independent approvers | Two | 2 (lower bound) | Neither may be the requester, a recovery account, or a Business Owner or reviewer of the affected workspace |
| Security contact involvement | Security contact or authorised deputy is one of the two approvers | Or: told at request and able to object before the grant | O5 |
| Written justification | Mandatory | Mandatory (minimum length) | Shown to approvers and kept in the audit record |
| Automatic removal | On, with verification | Always on | Removal is read back; a failed removal is alerted and retried, never silently left |
| Audit history | Complete | Always on | Request, each approval or objection, escalation, grant, every action by the account during recovery that RENORYS can see, removal and verification |

No value is in code: the defaults are the policy record's initial content, and the page shows when a setting
differs from the recommended default.

**What recovery accounts never get** (enforced by the single eligibility check, section 5): Business Ownership,
ordinary access reviews, recertification tasks or emails, any approval (their own recovery included), delegated
approver roles, or standing permission on any workspace.

## 8. Controlled alternative route when RENORYS is unavailable

RENORYS must never be the only way to recover a workspace. The alternative route is a documented, customer-owned
procedure, not a hidden RENORYS feature:

1. **Who:** the customer's Microsoft 365 administrators (Global, SharePoint or Teams administrator) under the
   customer's own emergency access procedure, with the security contact or deputy informed.
2. **When:** RENORYS is unavailable, or its approval process can't operate (for example, fewer than two
   approvers can be reached within the escalation window and the incident can't wait).
3. **How:** add the person as group owner (Entra or Teams admin centre) or site collection administrator
   (SharePoint admin centre), time-boxed by the procedure, with written justification recorded in the
   customer's own ticketing system.
4. **Afterwards, in RENORYS:** the next directory and permission read shows the change as drift (a native owner
   not recorded in RENORYS). The administrator records the incident against the workspace (who, why, when,
   ticket reference), appoints Business Owners through an ownership change request, and the out-of-band access
   is removed and verified. Until then the workspace shows "Recovered outside RENORYS: reconciliation needed".
5. **Runbook:** delivered with the build as a one-page procedure the customer adopts; RENORYS supplies the
   checklist and the drift report, not the tenant permissions.

This route uses the customer's tenant administration, so it needs no new RENORYS permission and can't be
switched off by a RENORYS failure. Tenant Global Administrator break-glass accounts stay separate from RENORYS
recovery accounts.
