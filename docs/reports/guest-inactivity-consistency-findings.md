# Guest inactivity: findings and proposed correction (24 December 2026)

**Status:** findings only. Nothing has been changed in the guest lifecycle or its enforcement. Every change
below needs the product owner's approval. It would be developed separately from the Governance Reports and
tested on CloudAventa UAT only.

## The agreed rule

| Guest status | Treatment |
|---|---|
| Invitation pending | Pending invitation |
| Invitation accepted, no recorded sign-in | No sign-in recorded |
| Sign-in information unavailable | Not available |
| Last successful sign-in within 120 days | Active |
| Last successful sign-in beyond 120 days | Inactive |
| Account disabled | Disabled, whatever the sign-in activity |

The account creation date is never shown or used as the last successful sign-in. Any rule for guests
who never sign in or never accept their invitation would be a separate lifecycle rule.

The Governance Reports already follow this rule (`app/domain/reports.py`, `guest_activity`). They read only
`lastSuccessfulSignInDateTime`.

## Findings in the existing guest lifecycle

All references are to `services/api/app/services/guest_lifecycle_service.py` unless stated otherwise.

1. **What is displayed falls back to a creation date.**
   - `sign_in_view` (lines 154–173): when sign-in data is available but no sign-in is recorded, it counts days from `createdAt` (`since = last or createdAt`). It can return `inactive = True`.
   - The `createdAt` it uses is when RENORYS created its guest record (the enrolment or request date), not the Entra account's creation date.
2. **Enforcement falls back too.** `_inactive_for_enforcement` (lines 176–187) uses the latest of last sign-in, last renewal and `createdAt`. A guest who never signed in therefore becomes "inactive" 120 days after their record was created.
3. **Pending invitations are not told apart.** An invited guest who never accepted has an Entra account, so their sign-in is read, no sign-in is found, and they fall into the creation-date path.
4. **Disabled accounts are not considered** in the inactivity view.
5. **"Successful" is not guaranteed.** `providers/guest_directory.py` lines 92–97 fall back to the last interactive or non-interactive sign-in *attempt* when no successful sign-in is recorded.
6. **The display and enforcement disagree.** The display ignores the last renewal; enforcement includes it.
7. **What the screens show.**
   - `components/shared/lifecycle/common.tsx` (around lines 241–252) shows "N days since the account was created" with an *Inactive* badge.
   - `components/shared/lifecycle/renewal-tasks.tsx` (around lines 89–96) shows "No sign-in recorded · Inactive".
   - The creation date is never labelled as the last sign-in, but a guest who never signed in is presented as *Inactive*.

## Can it disable or delete a guest? Yes, but only under conditions that don't hold today

**The path:**
1. The lifecycle tick runs `gls.tick`.
2. The guest is flagged inactive and audited.
3. With the inactivity action `disable` (the default), `disable` starts a 30-day recovery period and notifies the sponsors.
4. When that period ends, deletion is recorded.

**What has to be true at each stage:**

| Outcome | What has to be true |
|---|---|
| **Nothing happens** (today) | Sign-in data is unavailable: AuditLog.Read.All isn't granted, so the path is dormant. |
| **Recorded only** (default policy, once sign-in data becomes readable) | A guest with no sign-in 120 days after their record was created, pending invitations included, is flagged *Inactive* and *Disable pending*, and 30 days later *Deletion pending*. Sponsors and escalation contacts are notified that the guest "is to be disabled" or "is to be deleted". Nothing changes in Entra ID. |
| **Real disable** | All of the above, plus `enforcement.guestDisable` switched on and User.EnableDisableAccount.All granted. |
| **Real delete** | All of the above, plus `enforcement.guestDelete` switched on and User.ReadWrite.All granted. |

Both enforcement switches are off by default and off on UAT. So no guest can be disabled or deleted today,
and none could be until AuditLog.Read.All is granted *and* an enforcement switch is turned on. However,
granting AuditLog.Read.All alone would start misleading *Inactive*, *Disable pending* and *Deletion
pending* records and notices for guests who have never signed in. **The correction should therefore be
approved and in place before AuditLog.Read.All is requested.**

## Proposed correction (for approval; not implemented)

1. **One shared rule.**
   - The guest lifecycle uses the same activity states as the reports: Pending invitation, Not available, No sign-in recorded, Active, Inactive, plus Disabled as an independent status.
   - Only a recorded successful sign-in older than the threshold makes a guest *Inactive*.
2. **Display (`sign_in_view`):**
   - no creation-date fallback;
   - a pending invitation comes first;
   - "No sign-in recorded" without an *Inactive* badge;
   - Disabled shown as its own status.
   - The notice text in `renewal_summary` and the pending action in `view_identity` change to match.
3. **Enforcement (`_inactive_for_enforcement` and the tick).** **This is an enforcement change and needs explicit approval.**
   - Only a recorded successful sign-in, or a later renewal, counts.
   - Pending invitations and "no sign-in recorded" never trigger the inactivity action.
   - Effect: fewer guests flagged. No guest who was safe before becomes subject to an action.
4. **Successful sign-ins only.** `guest_directory._last_sign_in` stops falling back to sign-in attempts. If no successful sign-in is recorded, the guest is "No sign-in recorded".
5. **Separate optional rule (later, if wanted).** "Never signed in / never accepted after N days", with its own setting, off by default, and its own wording ("Invitation not accepted" or "Never signed in"), never "Inactive".
6. **Screens:** `common.tsx` and `renewal-tasks.tsx` show the agreed state names. `lib/api/lifecycle.ts` types gain the new states.
7. **Tests:** existing enforcement tests keep passing (they all use a real sign-in). New tests cover the pending, no-sign-in-recorded, disabled and attempt-only cases.

**Estimate:** about 1 working day, including tests. It would be done after the reporting phases, or alongside
them if approved, on its own branch and its own commit. It doesn't touch the report code.
