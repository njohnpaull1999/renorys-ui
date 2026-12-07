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

Four settings on the API. None holds a credential: RENORYS acts through its own
app registration and never signs in as a technical owner.

| Setting | Default | Meaning |
|---|---|---|
| `RENORYS_OWNERSHIP_MODEL` | `native` | `native` or `business`. Any other value is treated as `native`. |
| `RENORYS_TECHNICAL_OWNERS` | empty | UPNs or Entra object IDs, comma-separated. |
| `RENORYS_OWNERSHIP_PILOT_WORKSPACES` | empty | Existing workspaces that may be reconciled: workspace ids, or `*`. |
| `RENORYS_ADMIN_OWNERSHIP_CHANGES` | `false` | Whether an administrator may change Business Owners without approval, as an audited exception. |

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
| A Business Owner is added (an approved ownership change request) | Added as a group member only. Recorded as an owner in RENORYS and audited as such. |
| An owner revokes someone | Members and visitors as before. A Business Owner is changed only by an ownership change request. The technical owner can't be revoked or granted through the access panel. |
| An **existing** workspace | **Nothing.** Its native owners stay as they are until an administrator reconciles it, and only if it is named in `RENORYS_OWNERSHIP_PILOT_WORKSPACES`. |

## Changing Business Owners: by request and approval

A workspace's Business Owners change only through an ownership change request
(`services/api/app/services/workspace_change_service.py`).

| Request | What it does when approved |
|---|---|
| Add a Business Owner | Adds the person as a Business Owner (a group member under the business model). |
| Replace a Business Owner | Adds the new owner, then removes the old one, in that order. |
| Remove a Business Owner | Removes the person. Refused if it would leave fewer than the minimum. |
| Transfer primary ownership | Makes another existing Business Owner the primary. |

- **Nothing changes until every required approval is given.** The workspace is
  re-checked at that moment; if it can no longer be applied the request is marked
  Failed with the reason, and can be retried.
- **Who approves:** the workspace's other Business Owners, by the existing approval
  policy. The requester, the person being added or removed and the person being
  replaced can't approve. If no one else is left, it goes to the delegated
  Workspace Approver; if there is none, the request is refused at submission with
  the reason. A workspace behind an ethical wall, of a restricted type, or with a
  hidden label also needs the governance stage, as access requests do.
- **Where it shows:** My Requests (requester), Approvals (approvers), the
  workspace's Access tab, and the audit log (submitted, each decision, applied,
  failed, cancelled, refused).
- **Direct changes are closed.** Granting Owner to a person, or revoking a Business
  Owner, through the access panel or its API is refused and audited.
- **Administrator exception.** `RENORYS_ADMIN_OWNERSHIP_CHANGES` (default off)
  lets an administrator with `workspace.inventory.manage` on the workspace change
  owners without approval, with a justification of at least 20 characters, audited
  as exceptional. Off, the route refuses.

**Limitation to decide on:** a workspace with one Business Owner and no delegated
Workspace Approver can't have its owner changed until an approver is delegated or
the administrator exception is switched on.

## Existing workspaces: assessment, preview, reconciliation and rollback

`GET /workspaces/{id}/ownership` reads Microsoft 365 and reports one of:

- `not-enforced`: the model isn't enforced in this deployment.
- `compliant`: a technical identity holds native ownership and no Business Owner does.
- `reconciliation-required`: with the ordered list of what would change.
- `unknown`: Microsoft 365 couldn't be read; nothing is claimed either way.

**Preview** (`GET /workspaces/{id}/ownership/preview`, and Administration →
Ownership Reconciliation) changes nothing and shows: the existing native owners,
the Business Owners, the proposed native owners, each membership change, the
effect on each person's access, policy exceptions, and the rollback actions that
would undo it. It says whether the change can be run and, if not, why.

**Reconcile** (`POST .../ownership/reconcile`) is for an administrator with
`workspace.inventory.manage` on that workspace. It runs only when the model is
enforced **and** the workspace is named in `RENORYS_OWNERSHIP_PILOT_WORKSPACES`.
In order, stopping at the first thing that goes wrong:

1. Adds the technical ownership identity as a native owner.
2. Reads Microsoft 365 again and confirms it is there. If not, it stops; no
   Business Owner has been touched.
3. For each Business Owner who is a native owner: ensures they are a member, then
   removes their native ownership.

Each run is stored with its steps and the state before it. Every step, including
a failed one, is audited against the workspace.

**Rollback** (`POST .../ownership/rollback`) undoes the last run from its stored
record: it restores each Business Owner's native ownership first, confirms it,
and only then removes the technical identity if the run added it. A run that
stopped part-way rolls back only what it did.

Native owners who are neither a Business Owner nor a technical identity are
reported as exceptions and never changed. There is no bulk or scheduled
reconciliation in V1, deliberately.

## Microsoft 365 constraints

These are properties of Microsoft 365, not choices made here. Items marked
**verify in UAT** have not been proven against a live tenant.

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
   notices. **Verify in UAT.**
6. **The technical owner should be a user account, not a service principal.** Entra
   accepts a service principal as a group owner, but Teams and SharePoint do not
   treat it as one consistently. A dedicated cloud-only account with interactive
   sign-in restricted is the expected shape. **Verify in UAT**, including whether
   the Teams client shows the Team correctly when its only owner has no Teams licence.
7. **Scale of one identity owning many groups.** Entra limits how many directory
   objects one identity can own and be a member of. Confirm the current limits
   with Microsoft before a tenant-wide rollout, and configure more than one
   technical identity if needed. **Not verified.**

## Standalone SharePoint sites (no Microsoft 365 group)

A standalone site is **not** equivalent to a group-connected one and is not
treated as one.

| | Group-connected | Standalone |
|---|---|---|
| Native owner | Group owner | Site collection administrator, and members of the site's Owners group |
| Business Owner's access | Group member (Edit through the Members group) | Would be the site's Members group (Edit) |
| How RENORYS changes it | Microsoft Graph group owners and members | **Not changed by RENORYS in V1** |

**What V1 does:** an assessment only, shown in the preview. From the latest
permission scan it reports the SharePoint groups with Full Control, the groups
with Edit, people holding Full Control directly, Business Owners holding Full
Control, the count of unique permissions, the configured technical
administrators, and a recommended model.

**Limitations, stated in the product as well:**

- Site collection administrators are not read by the permission scan. The
  assessment says so and shows no value, not "none".
- Members of the site's Owners group are not expanded.
- RENORYS does not move a standalone site's Full Control to a technical identity
  and does not change its SharePoint groups. Reconcile and rollback are refused.
- Business Owners of a standalone site are a RENORYS record only. Ownership
  change requests still apply to that record, and are approved and audited.
- A site that has never been scanned is reported as not checked.

**What it would take:** SharePoint permission writes (site collection
administrators and site group membership) through the SharePoint API, which is
expected to need the SharePoint `Sites.FullControl.All` application permission,
and a UAT site to prove it. Not started and not verified; needs a decision.

## Teams channels

Assessed from Microsoft's model. **RENORYS changes no channel's membership or
ownership, and V1 reads none.**

| Channel type | Who owns and who has access | Effect of the business ownership model | V1 |
|---|---|---|---|
| **Standard** | No owners or members of its own: the Team's. Files live in the Team's site. | Fully covered by the Team's group. A Business Owner (a member) keeps access; channel moderation settings that only Team owners can change pass to the technical owner. | Covered through the Team. Nothing separate to assess. |
| **Private** | Its own owners and members, a subset of the Team's members, and its own SharePoint site. A Team owner can see that it exists and can manage or delete it, but can't read it unless they are a member of it. Each must keep at least one owner. | Channel ownership is separate from Team ownership, so removing a Business Owner's *Team* ownership does not remove their *channel* ownership. The technical owner does not gain access to the channel's content. | **Not read, not changed.** Channel owners are a known gap in the assessment. Access reviews list this as a category that isn't reviewed here. |
| **Shared** | Its own owners and members, who can include people outside the Team and, with B2B direct connect, outside the organisation. Its own SharePoint site. | As private, plus external participants who are not guests in the directory and so don't appear in guest reports built from group membership. | **Not read, not changed.** External participants of shared channels are not shown in Guest Access. Stated on that basis; not claimed as covered. |

**Consequences to accept or schedule:**

- A Business Owner who owns a private or shared channel keeps that native
  ownership after reconciliation. That is correct for now (removing it would be
  destructive and could orphan the channel), but it means "no Business Owner
  holds native ownership" is true of the Team and its group, not of its channels.
- Reading channel owners and members needs the Graph application permissions
  `Channel.ReadBasic.All` and `ChannelMember.Read.All`. RENORYS does not request
  them today; adding them is a tenant consent change that needs approval.
- Shared channel participants from another organisation can only be listed per
  channel; there is no tenant-wide list.

## Controlled Microsoft 365 validation plan (UAT)

**Nothing in this plan has been run.** It needs, from the owner: the UAT technical
ownership identity (a UPN or object id, never a password), and the test
workspaces to use. Until then the model stays off everywhere.

**Guard rails for the whole plan**

- UAT tenant objects created for the test only. No existing production workspace
  is named in the pilot list, and the pilot list is never `*`.
- Set on the UAT API only: `RENORYS_OWNERSHIP_MODEL=business`,
  `RENORYS_TECHNICAL_OWNERS=<identity>`,
  `RENORYS_OWNERSHIP_PILOT_WORKSPACES=<the test workspace ids>`. These are plain
  settings, set with `az containerapp update --set-env-vars` on the UAT app.
- Record the native owners of each test workspace before starting.
- Roles: **Admin** (RenSpace administrator), **Owner A** and **Owner B** (Business
  Owners), **Member** (no responsibility), **Tech** (the technical identity; nobody
  signs in as it).

| # | Scenario | Steps | Expected | Evidence to keep |
|---|---|---|---|---|
| V1 | New group-connected site | Owner A requests a Team Site with Owner B as secondary; approve; wait for provisioning. | In Entra the group's only owner is Tech; A and B are members. The workspace shows A (primary) and B as Business Owners and "Separated". A and B can edit files and can't open Site permissions. | Group owners and members in Entra; the Access tab; audit entries |
| V2 | New Teams workspace | As V1, with a Microsoft Team. | As V1. The Team opens in the Teams client for A and B; they can post and add files; "Manage team" doesn't offer owner actions. Note what Teams shows when the only owner is Tech (constraint 6). | As V1, plus screenshots from Teams |
| V3 | Standalone site | Register an existing standalone UAT site; run a permission scan; open its preview. | The preview shows the assessment and limitations. Reconcile is not offered. Nothing in SharePoint changes. | Preview; site permissions before and after |
| V4 | Existing registered workspace: preview | For a registered UAT workspace whose native owners are A and B, name it in the pilot list and open the preview. | Existing native owners A and B; proposed native owner Tech; A and B become members; access impact "Full Control → Edit"; rollback actions listed; "can run". Nothing changed yet. | Preview; Entra owners unchanged |
| V5 | Reconcile it | Admin runs the reconciliation. | Steps complete in order. Entra: owner Tech only; A and B are members. Status "Separated". Audit has each step. | Run record; Entra; audit |
| V6 | Primary and secondary changes | Owner A requests a transfer of primary to B; B can't approve their own gain, so check who is asked; approve. Then request adding a third owner, and replacing B. | Nothing changes before approval. After it, RENORYS shows the new owners; in Entra they are members, never owners. The requester can't approve. | My Requests; Approvals; Entra; audit |
| V7 | Last technical owner protection | In the Access tab try to revoke Tech; then by API. Then, as a tenant admin in Entra, try to remove Tech as the only owner. | RENORYS refuses both and audits it. Entra refuses to remove the last owner. | Refusal messages; audit |
| V8 | Failed reconciliation | Set `RENORYS_TECHNICAL_OWNERS` to an identity that doesn't exist, and run the reconciliation on a second test workspace. | It stops at step 1 or 2. A and B are still native owners. The run is recorded as failed, with the reason. Status is "Not enforced: the technical owner can't be resolved", never "Separated". | Run record; Entra unchanged |
| V9 | Rollback | Roll back V5. | A and B are native owners again, confirmed before Tech is removed. Status returns to reconciliation required. | Run record; Entra; audit |
| V10 | Drift | As a tenant admin, add A as a native owner in Entra after V5. | The next read reports reconciliation required. RENORYS doesn't claim to have prevented it. | Assessment |
| V11 | Owner notifications | Ask to join the Team from Teams as Member; request site access from SharePoint. | Note where each notification goes (constraint 5). | Notes |

**Exit:** V1 to V9 pass, with the evidence, before the model is enabled for any
further workspace. V10 and V11 are observations that set operating guidance.
Afterwards remove the three settings, or leave the pilot list naming only the test
workspaces.

## What is and isn't claimed

- "Separated" is shown only for a workspace whose native owners were read from
  Microsoft 365 and found to be the technical identity alone.
- Enforcement is **off in every environment**. The code paths for new workspaces,
  new owners, reconciliation and rollback are covered by tests against the
  in-memory provider. **Against Microsoft Graph they are unverified** until the
  plan above is run.
- RENORYS does not continuously prevent a native owner being added outside it. A
  later drift shows as `reconciliation-required` the next time the workspace is read.
- Channel owners and standalone-site administrators are outside what "Separated" means.

## Not in V1

- Changing native ownership of standalone SharePoint sites.
- Reading or changing private and shared channel owners and members.
- Bulk or scheduled reconciliation, and a tenant-wide ownership report.
- Inviting new guests. Guest access requests are for guests already in the directory.
