# RenSpace: business ownership and technical ownership

RenSpace V1 specification, sections 8 and 9. Code: `services/api/app/domain/ownership.py`
(the rule), `services/api/app/services/ownership_service.py` (assessment and
reconciliation), `components/shared/renspace/ownership-summary.tsx` (what people see).

## The two kinds of owner

| | Business Owner | Technical owner |
|---|---|---|
| What it is | The person accountable for the workspace: who has access, its reviews, its lifecycle | Whoever holds native Microsoft 365 ownership (Group Owner, and through it Teams owner and SharePoint Full Control) |
| Where it is recorded | RENORYS: the workspace's `owners` (first is primary, the rest secondary) | Microsoft 365 |
| Under the **native** model (default) | Also the native owner | The Business Owners |
| Under the **business** model | Microsoft 365 group **member** (Edit) | The configured technical ownership identities |

Everything RenSpace does for an owner (approvals, access reviews, certification,
adding and revoking access, the last-owner and minimum-owner rules) follows the
Business Owner record, under either model. Moving native ownership changes what
an owner can do *directly in Teams and SharePoint*, not what they can do in RenSpace.

## Configuration

Three settings on the API. None holds a credential: RENORYS acts through its own
app registration and never signs in as a technical owner.

| Setting | Default | Meaning |
|---|---|---|
| `RENORYS_OWNERSHIP_MODEL` | `native` | `native` or `business`. Any other value is treated as `native`. |
| `RENORYS_TECHNICAL_OWNERS` | empty | UPNs or Entra object IDs, comma-separated. |
| `RENORYS_OWNERSHIP_PILOT_WORKSPACES` | empty | Existing workspaces that may be reconciled: workspace ids, or `*`. |

The model is **enforced** only when it is `business` *and* at least one technical
owner is configured. A group must have an owner, so without a technical identity the
only candidates are the Business Owners; RENORYS then keeps the native behaviour and
says so (`enforced: false`, with the reason) rather than claiming a restriction it
has not applied.

With the defaults nothing changes anywhere. Production is not configured and is
not affected by this release.

## What happens when it is enforced

| Operation | Behaviour |
|---|---|
| A new workspace is provisioned | The group is created with the technical ownership identities as owners and the requested Business Owners as members. If a technical identity can't be resolved the step fails: it does not fall back to making the Business Owners native owners. |
| An owner adds a Business Owner | Added as a group member only. Recorded as an owner in RENORYS and audited as such. |
| An owner revokes someone | Unchanged, counted against Business Owners. The technical owner can't be revoked or granted through the access panel. |
| An **existing** workspace | **Nothing.** Its native owners stay as they are until an administrator reconciles it, and only if it is named in `RENORYS_OWNERSHIP_PILOT_WORKSPACES`. |

## Existing workspaces: assessment and controlled reconciliation

`GET /workspaces/{id}/ownership` reads Microsoft 365 and reports one of:

- `not-enforced`: the model isn't enforced in this deployment.
- `compliant`: a technical identity holds native ownership and no Business Owner does.
- `reconciliation-required`: with the ordered list of what would change.
- `unknown`: Microsoft 365 couldn't be read; nothing is claimed either way.

`POST /workspaces/{id}/ownership/reconcile` (permission `workspace.inventory.manage`
at tenant scope) does, in order, stopping at the first thing that goes wrong:

1. Adds the technical ownership identity as a native owner.
2. Reads Microsoft 365 again and confirms it is there. If not, it stops; no
   Business Owner has been touched.
3. For each Business Owner who is a native owner: ensures they are a member, then
   removes their native ownership.

Every step, including a failed one, is written to the audit log against the
workspace and shown under "Ownership history". A run that stops part-way can be
run again and continues from what Microsoft 365 then shows. Native owners who are
neither a Business Owner nor a technical identity are reported and never changed.

There is no bulk or scheduled reconciliation in V1, deliberately.

## Microsoft 365 constraints

These are properties of Microsoft 365, not choices made here. Items marked
**verify in UAT** have not been proven against a live tenant in this phase.

1. **Group Owner cannot be separated from Full Control.** Owners of a Microsoft 365
   group are owners of the connected SharePoint site and of the Team. There is no
   "accountable but not privileged" native role, which is why the Business Owner is
   a RENORYS record and a group member.
2. **A group must keep at least one owner.** Microsoft Graph refuses to remove the
   last one. The reconciliation therefore adds the technical owner first; the
   refusal is passed on if it ever occurs.
3. **Members have Edit, not Full Control,** through the site's Members group. A
   Business Owner can no longer change site permissions, site settings, or Team
   settings and membership directly; they do it through RenSpace.
4. **Tenant administrators are unaffected.** Global, SharePoint and Teams
   administrators can always change ownership in Microsoft 365. RENORYS can detect
   that (the assessment shows it) but cannot prevent it. The existing break-glass
   arrangements are untouched.
5. **Notifications that Microsoft sends to group owners go to the technical owner**:
   Teams join requests, SharePoint access requests, and group expiration renewal
   notices. Requests for access should go through RenSpace; group expiration
   policies, if used, need the technical identity to be handled (a monitored
   mailbox, or renewal by RENORYS). **Verify in UAT.**
6. **The technical owner should be a user account, not a service principal.** Entra
   accepts a service principal as a group owner, but Teams and SharePoint do not
   treat it as one consistently. A dedicated cloud-only account with interactive
   sign-in restricted is the expected shape. **Verify in UAT**, including whether
   the Teams client shows the Team correctly when its only owner has no Teams licence.
7. **Scale of one identity owning many groups.** Entra limits how many directory
   objects one identity can own and be a member of. Before a tenant-wide rollout
   confirm the current limits with Microsoft for the expected number of workspaces,
   and configure more than one technical identity if needed. **Not verified.**
8. **Private and shared channels have their own owners**, separate from the Team's.
   V1 does not assess or change channel ownership.
9. **Sites without a Microsoft 365 group** (standalone SharePoint sites) are not
   covered by the access provider, which works through the group. Their state is
   reported as `unknown`; the specification's "Edit for the Business Owner, site
   collection administrator for the technical owner" is **not implemented in V1**.

## What is and isn't claimed

- "Separated" is shown only for a workspace whose native owners were read from
  Microsoft 365 and found to be the technical identity alone.
- Enforcement for *new* workspaces and *new* Owner grants is in the code path and
  covered by tests against the in-memory provider; against Microsoft Graph it is
  **to be validated in UAT on designated test workspaces** before any wider use.
- RENORYS does not continuously prevent a native owner being added outside it. A
  later drift shows as `reconciliation-required` the next time the workspace is read.

## Not in V1

- An ownership-change *request* workflow (ask, approve, then change). Today an
  owner adds or removes a Business Owner directly; it is audited and protected by
  the minimum-owner rule.
- Standalone SharePoint sites (constraint 9) and channel owners (constraint 8).
- Bulk or scheduled reconciliation, and a tenant-wide ownership report.
