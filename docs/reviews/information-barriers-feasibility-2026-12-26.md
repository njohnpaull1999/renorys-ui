# Information barriers between divisions (GA and RBN): feasibility review

_26 Dec 2026. Review only: no code, configuration or tenant change._

## The requirement

- Workspaces of one division (for example GA) must not give access to members of
  another division's Entra group (for example the RBN dynamic group), and the
  other way round.
- The division groups may hold thousands of members.
- A security group must be refused on a GA workspace if any of its effective
  members, nested groups included, is in the RBN group. The refusal must say why.
- The pairs should be configured, not hard-coded to GA and RBN.

**Conclusion:** practical, with the permissions RENORYS already holds. RENORYS
can **prevent** a barrier breach on every change made through RENORYS and
**detect** one made directly in Microsoft 365. It cannot **prevent** a change
made outside RENORYS; only Microsoft Purview Information Barriers can.

## 1. What RENORYS has today

| Piece | State |
|---|---|
| Barrier enforcement | **None.** No access path checks a barrier. |
| Policies → Information Barrier screen (`components/platform/policies/policy-builder.tsx`, `lib/platform/sample-policies.ts`) | Proof of concept on **sample data**. It shows a "GA Information Barrier" and sample violations, but nothing is saved or enforced. |
| `INFORMATION_BARRIERS_ENABLED` (`config.py`, `providers/graph.py`) | Only decides whether a deal site records "ethical wall not applied" as a control gap. Enforces nothing. |
| Readiness (`domain/readiness.py`) | Correctly states that Microsoft Graph has no Purview Information Barriers API, so RENORYS doesn't claim to verify Purview barriers. |
| Workspace division | Recorded on every workspace (`division_code`). It can be the barrier's anchor, instead of the site name prefix. |
| Membership reads (`providers/workspace_access.py`) | Built and used today: `checkMemberGroups` (transitive, 20 groups per call), `transitiveMemberOf`, `transitiveMembers` of a group, paged at 999. |
| Graph permissions | `User.Read.All`, `GroupMember.Read.All` and `Group.ReadWrite.All` are already held. They cover every read below. **No new permission or consent is needed.** |

## 2. The checks and their cost

### A person added to a workspace

- **Check:** one `checkMemberGroups` call, asking whether the person is in any group
  barred from this workspace's division. It is transitive, so nested membership
  and dynamic groups are covered.
- **Cost:** one Graph call, whatever the size of the groups.
- **Result:**

  | Person is in | GA workspace | RBN workspace |
  |---|---|---|
  | GA group only | Allowed (normal approval) | **Blocked** |
  | RBN group only | **Blocked** | Allowed |
  | Both | **Blocked** | **Blocked** |
  | Neither | Normal approval | Normal approval |

### A security group added to a workspace

Graph has no "does group X share any member with group Y" call. The proposed method:

1. Read the effective members of the group being added (`transitiveMembers`).
   5,000 members is 6 pages, a few seconds.
2. Compare them with the barred group's members, held by RENORYS (see 3).
3. If even one member is barred, refuse the whole group. The message names how many
   barred members, and through which nested group where Graph says so. Example:
   "Project-Finance-SG contains 15 members of RBN-Dynamic, which this GA workspace
   doesn't allow."

Each distinct group is expanded once per cycle and cached, not once per workspace.

### The barred groups' own membership

- RENORYS keeps a copy of each barred group's member object ids.
- **Initial read:** a full paged read. 30,000 members is about 30 calls.
- **Updates:** Graph delta queries (`groups/delta`) give the changes since the last read.
  A dynamic group's members are direct members, so delta covers it.
- **Freshness:** the copy is as fresh as the last sync (proposed: every 15–60 minutes,
  in the existing lifecycle job). A person check (`checkMemberGroups`) is always
  live, so only group comparisons depend on the copy.

**Storage needs your decision:**
- either a new table, which is a database migration and needs your approval;
- or the existing records store, with no migration. That is workable at tens of
  thousands of ids, but less efficient.

### Every place RENORYS gives access

The check must sit in one shared function, called from every path:

- direct add (`access_service.grant`);
- access requests, including on behalf (`access_request_service`);
- Business Owner and guest changes (`workspace_change_service`);
- group membership changes (`group_service`);
- ownership and the technical identity (`ownership_service`);
- agents (`agent_registry_service`);
- workspace creation (initial owners and members);
- the AI governance route that adds members.

Requests already approved are re-checked just before they are applied, as today.

## 3. Changes made outside RENORYS

These can't be prevented by RENORYS. Examples:

- an Entra administrator adds an RBN person to a security group that is already on a
  GA site;
- a site owner shares directly in SharePoint;
- someone changes a Microsoft 365 group in Entra.

What RENORYS can do:

- **Reconcile** on a schedule. For each governed workspace of a barred division,
  compare its effective members (Microsoft 365 group, SharePoint groups and direct
  permissions) with the barred groups.
- **Expand** each distinct group once per cycle. For about 30,000 sites this is the
  dominant cost, so it runs as a background job across the cycle, not on demand.
- **Raise** a High-severity Information Barrier violation naming the workspace, the
  person and the path (directly, or through which group). Then notify the people
  you choose.
- **Remediate** as you decide (see 5): notify only, remove the group or person, or
  lock the workspace with the existing lock.

Direct SharePoint permissions and sharing links need SharePoint reads, which are
already covered by `Sites.FullControl.All`. They make the scan slower, not
impossible.

## 4. Microsoft Purview Information Barriers

This is the only control that stops access inside Microsoft 365 itself. It blocks
users of one segment from finding and reaching the other segment's sites, Teams
and chats, whoever makes the change.

- **How it's managed:** Security & Compliance PowerShell, not Microsoft Graph. RENORYS
  can't create, read or verify the policies, as readiness already says.
- **What it needs:**
  - user segments defined from Entra attributes (for example Department);
  - a licence that includes Information Barriers (E5 or E5 Compliance);
  - a tenant-wide policy application.
- **Group membership as a segment attribute:** whether Purview accepts this for these
  groups, or whether a Department-style attribute is needed, **must be confirmed
  against Microsoft's current documentation before any design depends on it.**
- **Approval:** enabling it is a tenant-wide policy change, outside RENORYS, and needs
  your separate approval. It is not proposed here.

The robust design is both: Purview enforces inside Microsoft 365, and RENORYS
prevents breaches in its own flows, explains refusals, and detects and reports.

## 5. Decisions needed before building

1. **Pairs:** which divisions bar which Entra groups (by object id), and whether a
   barrier is two-way (GA↔RBN) or one-way.
2. **Exemptions:** compliance officers, service and technical identities,
   emergency (break-glass) accounts. These are named groups that bypass the check,
   with every use audited.
3. **Owners too:** whether the barrier also refuses a Business Owner nomination.
   Recommended: yes.
4. **Guests:** guests are not in the division groups, so the barrier doesn't affect
   them. Confirm.
5. **Later breaches:** notify only, remove automatically, or lock the workspace.
   Recommended to start with: notify the Business Owners and Service
   Administrators. Never remove automatically without your approval.
6. **Storage:** a database migration, or the records store (see 2).
7. **UAT test data:** two security groups (GA and RBN) and a nested group in the
   CloudAventa tenant. Creating them is a directory change and needs your approval.
8. **Purview:** whether to investigate Purview Information Barriers for CloudAventa
   UAT separately.

## 6. Suggested phases (after approval)

1. **Prevent.** A barrier policy configured under Administration → Policies (replacing
   the sample screen's data), and the shared check on every RENORYS path. Person
   checks are live; group checks use expansion plus the cached barred membership.
   Refusals say why.
2. **Detect.** The scheduled reconciliation, violations in the governance reports,
   and notifications. Remediation as decided in 5.
3. **Native enforcement.** Purview Information Barriers, configured outside RENORYS
   and separately approved. RENORYS reports it as "not verifiable by RENORYS".

## 7. Risks

- A group check is only as fresh as the barred-group copy. A person check is always
  live.
- A very large group being added (tens of thousands of members) takes seconds to
  expand. Show "checking…" and cache the result.
- Graph throttling during the full reconciliation. Use the existing retry and
  back-off, and spread the scan across the cycle.
- Breaches made outside RENORYS are detected after the fact, not prevented, unless
  Purview is in force.
