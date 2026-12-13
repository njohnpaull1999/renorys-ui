# Consolidated delivery sequence: lifecycle governance and ownership (13 December 2026)

This is the plan for what remains. Nothing in it is built yet, apart from what the "Reuse" column names. It
continues the gap analysis in the delivery report (P6.8, items D2–D14) and adds the ownership work approved in
addenda D and E.

**Principle:** ownership and recovery is a second track that runs alongside the lifecycle track. It does not
replace it or push it back. The two tracks share only the policy model (L1) and the eligibility rule (O1).

Completed work, which is kept and not redone:
- R1–R6, the group view headings and the violations badge (addendum E, `c47e939`);
- Unique Permissions at scale and the Excel export (addendum C, `8e508db`);
- the Part 6 performance work.

## 1. Requirements and where they land

| Requirement (as agreed) | Item | Phase | Reuse | New |
|---|---|---|---|---|
| Configurable lifecycle policies | L1 (D11) | 2 | Audited settings, the Settings page, the "applies at the next cycle" rule | A versioned policy record (workspace, guest, recovery), dry-run preview, timing validation |
| Automated Business Owner validity monitoring | L2 (D3) | 2 | Directory sync (`account_enabled`, deletions), owner validation, migration `0026` (owner lookup) | Delta query, owner-validity flag, orphaned-workspace queue |
| Ownership remediation | L3 (D3 + D12) | 2 | Ownership change requests (`OWNER_REPLACE`), the audited administrator exception | A remediation task, raised from L2, that ends in an ownership change request |
| Remaining administrator performance | L4 | 2 | Part 6 caches and indexed reads | Administrator Home, metrics and counters reading pre-computed figures. Needs the Phase 2 migration (P6.14) |
| Workspace renewal and recertification | L5 (D4) | 3 | `certifications`, `complete_review`, intervals per classification, review scope, the Escalated and Changes-requested states, administrator oversight (R5) | Automatic scheduling; real date columns (migration); renewal blocked while an owner is invalid; policy version on each record |
| Recertification with the agreed functional review stages (addendum B) | L6 | 3 | Existing review and certification pages | A seven-stage guided review with save and resume, built on the existing RENORYS recertification. It enhances it and does not replace it |
| Expandable AD groups and nested membership during recertification | L7 | 3 | The group view from P6.9 and addendum C (owners apart from members, nested groups, server-side search and paging); already opens in Access Reviews (checklist 19.11) | Placing it in each review stage, with the decision recorded per group |
| Automated email notifications and reminders | L8 (D5) | 3 | `notification_service.notify` (deduplicated, retried); `remind_certifications`; Graph `sendMail` | Configurable number, interval and lead time of reminders, escalation recipients, templates, cancelling reminders on renewal |
| Secure direct links and My Tasks integration | L9 (D12) | 3 | `my_work_service`, the My Tasks page, the Part 5 rule (each item appears once) | Task types for renewal, remediation, guests and unlocking; direct links that are checked for authorisation on every open and never carry a token |
| Bulk guest creation | L10 (D7) | 4 | Guest-domain rules; adding an existing guest | Invitations, bulk entry, duplicate detection, a result per guest |
| Guest sponsor management and renewal | L11 (D8, D9) | 4 | `GET /me/renspace/guests`, sponsors and expiry per workspace, `lapse_guests` | A guest identity record (sponsors, invitation state, renewal) and a check that each sponsor is still valid |
| Controlled guest disablement and re-enablement | L12 (D10) | 4 | — | Disable and re-enable behind a setting that is off by default, with an audit record and a reason |
| Controlled workspace locking and recovery | L13 (D6) | 5 | The archive pattern (reversible, recorded runs) | Lock and unlock behind a setting that is off by default. Unlocking is one way to recover a workspace |
| Ownership & Recovery | O1–O3 | Track O | Site administrator and group owner calls (already app-only) | O1: one eligibility rule. O2: recovery policy and request flow (section 7 of [ownership-and-recovery.md](ownership-and-recovery.md)). O3: grant, automatic removal and verification, the alternative route and its drift report |
| Technical ownership enforcement | O4 (D2) | 5, last | `ownership_service` (preview, reconcile, rollback), the pilot list | Turning it on per workspace, after T7–T9 and authorised reconciliation |

## 2. Sequence

```
Phase 2  Foundation (recorded only; no new permission)      L1 policies → L2 monitoring → L3 remediation tasks; L4 performance
Phase 3  Renewal                                             L5 scheduling → L6 staged review (with L7) → L8 notices → L9 My Tasks and links
Phase 4  Guests                                              L11 inventory and renewal → L10 invitations → L12 disable and re-enable
Phase 5  Enforcement                                         L13 locking → O4 technical ownership enforcement → full UAT scenarios and scale validation

Track O  Ownership & Recovery (in parallel with Phases 2–4)  D4 live tests T1–T9 → O1 eligibility (with L1) → O2 policy and requests → O3 grant and removal
```

**Dependencies:**

| Item | Depends on | Why |
|---|---|---|
| L2, L3, L5, L11 | L1 | Thresholds, intervals and sponsor rules come from the policy record |
| L3 | L2 | Remediation is raised from a detected invalid owner |
| L5, L6 | the Phase 2 migration | Due dates are stored as display text today. Scheduling 15,000 workspaces needs date columns and indexes |
| L6 | L5; L7 (built) | Stages hang off a scheduled renewal. The group view already exists |
| L8 | L5; a sender mailbox and Mail.Send for real email | In UAT, email is recorded only until a sender is approved |
| L9 | L3, L5, L11 | It lists the tasks those items create |
| L2, L8 reminders, O3 automatic removal | **a scheduler that runs while UAT is idle** | With minimum replicas kept at zero (N6, decided 13 December), background loops run only while the app is awake. Monitoring, reminders and automatic removal of recovery access must not depend on someone using the app. Proposed: a scheduled Container Apps job, an infrastructure change, so it needs approval (gate G4). Until then these run when the app wakes, and that limit is stated in the product |
| L10 | User.Invite.All consent | A new permission |
| L12 | User.EnableDisableAccount.All (or User.ReadWrite.All) and possibly User.RevokeSessions.All | A new permission that acts tenant-wide |
| L13 | Validation of the SharePoint lock and Teams/group access APIs on a test site; possibly SharePoint administration rights | Live behaviour isn't proven yet |
| O1 | L1 | The eligibility rule reads the recovery accounts from the policy record |
| O2, O3 | T7–T9 passed; O5 confirmed; a technical owner identity | Design open items O1–O3 and O5 |
| O3 automatic removal | the scheduler (above) | Access must be removed on time even when nobody is using RENORYS |
| O4 | L13, O3, S1–S4 and C1–C5 passed | Enforcement goes last |

## 3. Approval gates

| Gate | What you approve | Before |
|---|---|---|
| G0 | The test identities and workspaces in [uat-live-ownership-tests.md](uat-live-ownership-tests.md) section 2, then each live test | T1–T9 |
| G1 | Phase 2 scope (recorded only, no new permission) | L1–L4 |
| G2 | Database migrations: `0026` and `0027` to UAT (pending as N7 and N9), then the Phase 2 migration | L2 at scale, L4, L5 |
| G3 | A sender mailbox and Mail.Send scoped to it (UAT first) | Real email in L8 (otherwise recorded only) |
| G4 | The scheduler: a scheduled Container Apps job. Minimum replicas stay 0 | Reliable L2, L8 and O3 timings |
| G5 | User.Invite.All consent | L10 |
| G6 | User.EnableDisableAccount.All (and User.RevokeSessions.All if wanted), plus authorisation to use test accounts | L12 |
| G7 | API validation of lock and unlock on a test site, and any SharePoint administration rights | L13 |
| G8 | Technical owner identity; O5; the Ownership & Recovery build | O2, O3 |
| G9 | Technical ownership enforcement, per pilot workspace, with authorised reconciliation | O4 |
| G10 | Any retrospective clean-up (R7). Not approved | — |
| G11 | Production: the credential exposure follow-up (security release blockers), then a production release | Any production change |

**Can start once G1 is approved:** Phase 2 needs no new consent and changes nothing in Microsoft 365. At the same
time, G0 lets Track O start with the live tests.

## 4. Unchanged decisions

- **N6:** UAT minimum replicas stay at **0**. No Azure infrastructure setting is changed (13 December 2026).
- Technical ownership enforcement is **OFF**.
- No recovery identity is activated.
- Cloud Aventa's existing assignments are unchanged.
- No migration has been applied.
- Nothing has been pushed, merged or changed in production.
- The security release blockers remain.
