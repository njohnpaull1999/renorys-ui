# RenSpace: business ownership and technical ownership

RenSpace V1 specification, sections 8 and 9. Code: `services/api/app/domain/ownership.py`
(the rule), `services/api/app/services/ownership_service.py` (assessment and
reconciliation), `services/api/app/domain/standalone_ownership.py` and
`services/api/app/services/standalone_ownership_service.py` (standalone SharePoint
sites), `components/shared/renspace/ownership-summary.tsx` (what people see).

**Status: Implemented — Pending UAT Acceptance.** Enforcement is off in every
environment and has not been run against Microsoft 365.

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
| `RENORYS_OWNERSHIP_PILOT_WORKSPACES` | empty | **The workspaces the business model applies to** (since 27 Dec 2026; before, only which existing workspaces could be reconciled): workspace ids, or for a new workspace its requested, display or mail name; `*` for all. Empty: none. See `controlled-ownership.md` §2. |
| `RENORYS_ADMIN_OWNERSHIP_CHANGES` | `false` | Whether an administrator may change Business Owners without approval, as an audited exception. |

The model is **enforced** only when it is `business` *and* at least one technical
owner is configured. A group must have an owner, so without a technical identity the
only candidates are the Business Owners; RENORYS then keeps the native behaviour and
says so (`enforced: false`, with the reason) rather than claiming a restriction it
has not applied.

With the defaults nothing changes anywhere. Production is not configured and is
not affected by this release.

### The technical ownership identity

It is supplied as a **UPN or an Entra object ID** in `RENORYS_TECHNICAL_OWNERS`.
No name is built into the product. RENORYS never holds its password and nobody
signs in as it for RENORYS to work: **RENORYS's existing approved application
identity** (its app registration, with its certificate) makes every Microsoft 365
change. The technical identity is only *who is named as owner*.

**Proposed for UAT:** `RenSpace-TechnicalOwner-UAT@CloudAventa.onmicrosoft.com`.
This is a proposed name. **It is not assumed to exist**, and was not looked up or
created during this work: it is provisioned separately by the owner.

Required of the account (checked by hand in Entra before validation; RENORYS can
read some of it, not all):

| Requirement | Checked by |
|---|---|
| A member account in the UAT tenant, not a guest | RENORYS (Ownership Reconciliation shows "guest account" as a problem) |
| Exists and resolves from the configured UPN or object ID | RENORYS (shows "Not found in the directory") |
| No Global Administrator role | Owner, in Entra. RENORYS does not hold the permission to read directory roles |
| No SharePoint Administrator role | Owner, in Entra |
| No Teams Administrator role | Owner, in Entra |
| No unnecessary Azure roles (none is needed) | Owner, in Azure |
| No access to any production workspace | Owner. The pilot list names only UAT test workspaces, and is never `*` |
| No password stored in RENORYS | By design: there is no setting or field for one |
| No interactive sign-in needed for RENORYS to operate | By design. Restricting or blocking the account's sign-in (Conditional Access) is recommended and does not affect RENORYS |

**Where it is checked in the product:** Administration → Ownership Reconciliation
shows each configured identity, whether it was supplied as a UPN or an object ID,
whether the directory has it, its display name, sign-in name and object ID, and any
problem (`GET /ownership/technical-identities`, tenant-wide RenSpace administrators
only; reads the directory, changes nothing). With nothing configured it says so.

**Enforcement is not switched on globally.** Naming the identity does nothing by
itself: the model must also be `business`, and an existing workspace is touched
only if it is named in the pilot list and an administrator runs the reconciliation.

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
- **Who approves, in this order of precedence:**
  1. **Another eligible Business Owner** of the workspace, by the existing approval
     policy. The requester, the person being added or removed and the person being
     replaced are not eligible.
  2. **An authorised delegated Workspace Approver** whose scope reaches the
     workspace, when no eligible Business Owner is left.
  3. **An explicitly authorised governance administrator, as an audited exception**,
     only when neither of the first two exists. See "Single-owner workspaces" below.

  A workspace behind an ethical wall, of a restricted type, or with a hidden label
  also needs the governance stage, as access requests do.
- **Where it shows:** My Requests (requester), Approvals (approvers), the
  workspace's Access tab, and the audit log (submitted, each decision, applied,
  failed, cancelled, refused).
- **Direct changes are closed.** Granting Owner to a person, or revoking a Business
  Owner, through the access panel or its API is refused and audited.
- **Direct administrative change (separate, and off).** `RENORYS_ADMIN_OWNERSHIP_CHANGES`
  (default off) lets an administrator change owners *without a request*. It stays
  off. It is not the exception described next, which is a decision on a request.

### Single-owner workspaces

A workspace with one Business Owner used to be stuck: nobody but the owner could
approve a change to its ownership, and the owner can't approve their own request.
It no longer is.

When a Business Owner change has no eligible Business Owner and no delegated
Workspace Approver to decide it, the request is routed to **one stage: an
administrator exception**. Guest requests are not routed this way; they are still
refused when nobody but the people involved could decide.

| Rule | How it is enforced |
|---|---|
| Appropriate scoped permission | Only someone holding `workspace.inventory.manage` at a scope that reaches **this** workspace (the tenant, or the workspace's division) may decide. Not every administrator: an administrator of another division, a licensing administrator or a service administrator of another service is not asked and is refused |
| Mandatory business justification | Approval needs a justification of at least 20 characters. Without it the approval is refused and nothing changes |
| Recorded approval decision | The stage records who decided, when, the decision and the justification, on the request |
| Complete audit history | Submitted, routed as an exception (with why), approved "as an administrator exception" with the justification, applied or failed, rejected, cancelled, and every refused attempt |
| The last mandatory Business Owner is protected | The minimum number of Business Owners is checked at submission and again when the change is applied. An exception can't remove the last one |
| No self-approval | The requester, the person being added, removed or replaced can't decide, even if they are an administrator. If the only administrator is one of them the request waits for another |
| Not an approver otherwise | While an eligible Business Owner or delegate exists the administrator is not asked and can't decide |

In the product: the request shows "Waiting for an administrator exception"; the
administrator sees it in Approvals with **Approve as an exception**, which asks for
the justification; once applied it is marked "Approved as an administrator exception".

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

Standalone SharePoint site ownership **is in RenSpace V1**. A standalone site is
not equivalent to a group-connected one and is not treated as one: it has no group
owners and members, so its ownership is modelled from SharePoint's own objects.

**Status: built and tested against a stand-in; not run against SharePoint.** The
SharePoint REST provider (`SharePointStandaloneSites`) has never been executed
against a tenant. It is validated by plan scenario S1 before it is relied on.

### The separation model

| Object | What it is | Under the business model | Changed by RENORYS |
|---|---|---|---|
| **Owners group** (the site's associated Owners group, Full Control) | Native ownership of the site | Holds the approved **technical ownership identity**. No Business Owner | Yes: the technical identity is added; Business Owners are removed after being put in the Members group |
| **Members group** (associated Members group, Edit) | Collaboration | Holds the **Business Owners** and the site's members | Yes: a Business Owner is added if not already in it. Nobody is removed |
| **Direct Full Control** (a role assignment on the site to a person) | Native ownership that bypasses the groups | None held by a Business Owner | Yes, for a Business Owner only: removed after they are in the Members group |
| **Site collection administrators** | Above every permission on the site | **Visible, and reported** | **Never.** A Business Owner who is one is reported as an exception |
| Visitors group, sharing links, unique permissions on libraries, folders and files | Collaboration | Unchanged | Never (unique permissions are the permission scan's subject) |

**A Business Owner does not get unrestricted native ownership because they are a
Business Owner in RenSpace.** They are accountable in RenSpace and hold Edit in
SharePoint through the Members group.

**Legitimate collaboration is preserved.** No member or visitor is removed, no
library, folder or file permission is changed, and sharing settings are untouched.

### Privilege that would undermine the separation

Read from SharePoint and reported in the preview as exceptions. Any of them stops
the site being shown as "Separated", and none is changed automatically:

- A Business Owner who is a **site collection administrator**.
- A **group inside the Owners group** (a security group or Microsoft 365 group):
  its members hold Full Control and are not expanded.
- A **directory group with Full Control** assigned directly.
- **Another SharePoint group with Full Control** (not the Owners group).
- **Other people** in the Owners group, or with direct Full Control, who are neither
  a Business Owner nor a technical identity.
- Site collection administrators that **couldn't be read** (said to be unread, never
  shown as "none").
- A site with **no associated Members group**: reconciliation is refused, because
  Business Owners could not be given Edit through it.

Inherited privilege from tenant roles (SharePoint Administrator, Global
Administrator) is outside any site's permissions and is not visible here: see
constraint 4 above.

### Preview, execution and rollback

The same routes and the same page as a group-connected workspace; the service
recognises a standalone site (a registered workspace with a site and no group).

- **Preview** reads SharePoint and changes nothing. It shows the Owners group's
  members, the Members group, direct Full Control, site collection administrators,
  the Business Owners, what would change in order, the effect on access, the
  exceptions, how it would be undone, **the permissions the application needs**, and
  the limitations.
- **Controlled execution.** Only when the model is enforced, the workspace is named
  in the pilot list, SharePoint writes are enabled for the service, the site has a
  Members group, and a RenSpace administrator whose scope reaches the workspace asks
  for it after the preview. In order, stopping at the first failure:
  1. Add the technical identity to the Owners group.
  2. Read SharePoint again and confirm it is there. If not, stop: no Business Owner
     has been touched.
  3. For each Business Owner in the Owners group: ensure they are in the Members
     group, then remove them from the Owners group.
  4. For each Business Owner with direct Full Control: ensure they are in the
     Members group, then remove that assignment.

  The run is stored with the state before it and each change as it succeeds. Every
  step, and a stop, is audited against the workspace. A run that finishes while
  exceptions remain is recorded as "completed with exceptions" and the site is still
  shown as needing attention.
- **Rollback** undoes exactly what the stored run changed, privilege first: Business
  Owners go back into the Owners group and get their direct Full Control back;
  members the run added are removed from the Members group (people who were already
  members stay); and only then is the technical identity removed, and only if the
  run added it and someone else is in the Owners group. A rollback that fails can be
  run again.

### Limitations

- Site collection administrators are shown and never changed. Removing one needs an
  approved reconciliation plan for that site, carried out by a SharePoint
  administrator.
- Groups holding Full Control are reported; their members are not expanded or changed.
- The technical identity is placed in the Owners group. It is **not** made a site
  collection administrator.
- A standalone site SharePoint can't be reached for (no application certificate in
  that environment) is reported as unreadable, and nothing is offered.
- Needs the SharePoint application permission `Sites.FullControl.All` (or
  `Sites.Selected` with Full Control on the site), which RENORYS's application
  already uses for site-group membership. **Whether the present consent covers role
  assignment changes is to be confirmed in scenario S1.**

## Teams channels

**Active ownership enforcement for private and shared Teams channels is deferred
to RenSpace V2.** It is recorded in the Feature Completion Register as deferred.
In V1, RENORYS reads no channel's owners or members and changes none.

**Reconciling a Team's ownership does not govern its private or shared channels.**
A private or shared channel has its own owners and members and its own SharePoint
site. "Separated" on a Teams workspace is a statement about the Team and its
Microsoft 365 group. It is not a statement about its channels, and the product
says so in the preview of a Teams workspace.

| Channel type | Who owns and who has access | Effect of the business ownership model | V1 |
|---|---|---|---|
| **Standard** | No owners or members of its own: the Team's. Files live in the Team's site. | Covered by the Team's group. A Business Owner (a member) keeps access; settings only Team owners can change pass to the technical owner. | Covered through the Team |
| **Private** | Its own owners and members (a subset of the Team's), and its own SharePoint site. A Team owner can see that it exists and manage or delete it, but can't read it unless they are a member of it. Must keep at least one owner. | **None.** Channel ownership is separate from Team ownership. | Not read, not changed. Deferred to V2 |
| **Shared** | Its own owners and members, who can include people outside the Team and, with B2B direct connect, outside the organisation. Its own SharePoint site. | **None.** As private, plus participants from other organisations who are not guests in the directory. | Not read, not changed. Deferred to V2 |

**V1 keeps its registered-workspace inventory rules:** a Team is in RenSpace
because it is a registered workspace. Its channels are not separate workspaces, are
not enumerated, and the tenant is not scanned for them.

**Limitations and exceptions to accept in V1:**

- A Business Owner who owns a private or shared channel keeps that native
  ownership after the Team is reconciled. Removing it could orphan the channel.
- A private or shared channel's SharePoint site is not the Team's site. It is not a
  registered workspace, so neither group reconciliation nor standalone-site
  reconciliation reaches it.
- People in a shared channel from another organisation don't appear in Guest Access,
  which is built from RENORYS's records and permission scans of registered workspaces.
- Access reviews say that channel membership is not reviewed, rather than omitting it.

**What V2 needs:** the Graph application permissions `Channel.ReadBasic.All` and
`ChannelMember.Read.All` to read (a tenant consent change that needs approval),
`ChannelMember.ReadWrite.All` to change, a rule for the last channel owner, and a
decision on whether the technical identity may own a channel it is not otherwise a
member of.

## Controlled Microsoft 365 validation plan (UAT)

**Nothing in this plan has been run, and no live ownership has been changed.** It
starts only when the owner has supplied and approved (a) the technical ownership
identity and (b) the test workspaces. Until then the model stays off everywhere.

**Guard rails for the whole plan**

- **Only explicitly approved UAT test workspaces**, created for or given to the
  test. No production workspace is named in the pilot list, and the pilot list is
  never `*`.
- Set on the UAT API only: `RENORYS_OWNERSHIP_MODEL=business`,
  `RENORYS_TECHNICAL_OWNERS=<identity, by UPN or object ID>`,
  `RENORYS_OWNERSHIP_PILOT_WORKSPACES=<the test workspace ids>`. These are plain
  settings, set with `az containerapp update --set-env-vars` on the UAT app.
  Removing them restores today's behaviour.
- Nobody signs in as the technical identity. Sign-in and MFA are never bypassed.
- Roles: **Admin** (RenSpace administrator), **Owner A** and **Owner B** (Business
  Owners), **Member** (no responsibility), **Tech** (the technical identity).

**Step 0: the identity.** With the settings in place and before anything else:
Administration → Ownership Reconciliation shows the identity as "Found in the
directory", a member account, with its object ID. The owner confirms in Entra that
it holds no administrator role (see "The technical ownership identity"). If it is
not found, stop.

### What is put in front of the owner before any live change

For each test workspace, **before** a reconciliation or an ownership change is
run, this is produced from the preview and sent for approval. Nothing is run
until it is approved.

| Item | Source |
|---|---|
| Existing native ownership | Preview: existing native owners (group owners; or the Owners group, direct Full Control and site collection administrators for a standalone site) |
| Existing Business Owners | Preview: Business Owners, primary and secondary |
| Proposed ownership | Preview: proposed native owners |
| Proposed membership changes | Preview: membership changes, per person |
| Potential impact | Preview: impact on access, policy exceptions, and for Teams the channel limitation |
| Required permissions | Preview (standalone sites list them); for a group, Graph `Group.ReadWrite.All` as already consented |
| Rollback procedure | Preview: how it would be undone; the Roll back action; and the manual fallback (restore the recorded owners in Entra or SharePoint) |

### Scenarios

| # | Scenario | Steps | Expected | Evidence to keep |
|---|---|---|---|---|
| **S1** | **New standalone SharePoint site** | Owner A requests a standalone site (Communication Site or equivalent) with Owner B as secondary; approve; wait for provisioning. Open its preview as Admin. If it needs reconciling, send the pre-change information, get approval, run it. | SharePoint: the Owners group holds Tech; A and B are in the Members group; neither holds direct Full Control. Site collection administrators unchanged and listed. A and B can edit files and can't open Site permissions. Status "Separated", or "completed with exceptions" naming what remains. | Preview before and after; SharePoint site permissions and Owners/Members groups before and after; audit; run record |
| **S2** | **New Microsoft 365 group-connected site** | Owner A requests a Team Site with Owner B as secondary; approve; wait. | In Entra the group's only owner is Tech; A and B are members. RenSpace shows A (primary) and B as Business Owners and "Separated". A and B can edit and can't open Site permissions. | Entra owners and members; the workspace's Ownership box; audit |
| **S3** | **New Teams workspace** | As S2 with a Microsoft Team. Create one private channel owned by A. | As S2. The Team opens in Teams for A and B; they can post and add files; owner actions aren't offered. A still owns the private channel: RENORYS says channels aren't governed. Note what Teams shows when the only owner is Tech (constraint 6). | As S2, plus Teams screenshots and the channel's owners |
| **S4** | **Existing disposable workspace, for reconciliation** | A registered UAT workspace whose native owners are A and B, approved as disposable. Name it in the pilot list. Preview; send the pre-change information; get approval; reconcile; then roll back. | Preview: native owners A and B, proposed owner Tech, A and B become members, impact "Full Control to Edit", rollback listed, nothing changed. After reconcile: owner Tech only, A and B members, "Separated", each step audited. After rollback: A and B are native owners again, confirmed before Tech is removed. | Preview; Entra before, after and after rollback; run record; audit |

### Further checks on the same test workspaces

| # | Check | Expected |
|---|---|---|
| C1 | Primary and secondary changes: transfer primary to B; add a third owner; replace B | Nothing changes before approval. Afterwards RENORYS shows the new owners; in Microsoft 365 they are members, not owners |
| C2 | Single owner: reduce a test workspace to one Business Owner, request a new owner | Routed to an administrator exception; Admin approves with a justification; applied; audited as exceptional |
| C3 | Last technical owner: try to revoke Tech in the Access tab and by API; as a tenant admin try to remove Tech as the only owner in Entra | RENORYS refuses and audits. Entra refuses to remove the last owner |
| C4 | Failed reconciliation: point `RENORYS_TECHNICAL_OWNERS` at an identity that doesn't exist and run on a second disposable workspace | Stops at the first step. A and B are still native owners. Recorded as stopped, with the reason |
| C5 | Standalone rollback: roll back S1 if it was reconciled | Owners group, Members group and direct Full Control as recorded before the run |
| C6 | Drift: as a tenant admin add A as a native owner after S4's reconcile | The next read reports reconciliation required. RENORYS doesn't claim to have prevented it |
| C7 | Owner notifications: ask to join the Team as Member; request site access in SharePoint | Note where each goes (constraint 5) |

**Exit:** S1 to S4 and C1 to C5 pass, with the evidence, before the model is
enabled for any further workspace. C6 and C7 are observations that set operating
guidance. Afterwards remove the three settings, or leave the pilot list naming only
the test workspaces.

## What is and isn't claimed

- "Separated" is shown only for a workspace whose native ownership was read from
  Microsoft 365 and found to be as the model requires: for a group, the technical
  identity alone; for a standalone site, the technical identity in the Owners group,
  no Business Owner with Full Control, and no undermining exception.
- Enforcement is **off in every environment**. The code paths for new workspaces,
  new owners, reconciliation and rollback, for groups and for standalone sites, are
  covered by tests against in-memory providers. **Against Microsoft Graph and
  SharePoint they are unverified** until the plan above is run.
- RENORYS does not continuously prevent a native owner being added outside it. A
  later drift shows as `reconciliation-required` the next time the workspace is read.
- **Reconciling a Team does not govern its private or shared channels.** Channel
  owners, and site collection administrators, are outside what "Separated" means.
- RenSpace V1 is **not production-ready** while live ownership validation,
  authenticated UAT acceptance and the production security release blockers remain
  outstanding.

## Not in V1

- **Active ownership enforcement for private and shared Teams channels: deferred to V2.**
- Removing or changing site collection administrators.
- Expanding or changing the members of groups that hold Full Control on a site.
- Bulk or scheduled reconciliation, and a tenant-wide ownership report.
- Inviting new guests. Guest access requests are for guests already in the directory.

