# Controlled ownership: design review against the clarified requirements

Status: **for review. Nothing in this document has been built, changed or deployed.** Written 27 December 2026
against the controlled ownership design (`controlled-ownership.md`) and the three UAT pilots.

Items marked **(verify)** are Microsoft behaviours that aren't documented clearly enough to rely on; each has a UAT
test in section 8.

---

## 1. Summary

**The deciding fact.** On a site connected to a Microsoft 365 group (every Team, and every group-connected
SharePoint site), the group's **owners are site collection administrators**. That gives them Full Control
everywhere on the site, whatever permission level the SharePoint Owners group has. So a Business Owner who is a
native group or Team owner can always change access. No site setting or permission level stops that.

| Workspace kind | Recommended model | Business Owners natively hold | Who is the native owner |
|---|---|---|---|
| Standalone SharePoint site (no Microsoft 365 group) | A dedicated **Business Owners** SharePoint group with a custom **RENORYS Controlled Owner** permission level (Edit without permission management) | Controlled Owner | The technical identity, as the only site collection administrator and the Owners group's only member |
| Group-connected site and Microsoft Teams | **As built in the pilots**: Business Owners are native **Members** (Edit) | Member (Edit) | The technical identity, as the only group/Team owner |
| Either, for a genuine need | A **time-limited, approved and audited exception** granted and withdrawn by RENORYS | Full Control or native ownership, for the approved period only | Unchanged |

**Dynamic membership is not recommended.** It stops manual membership changes, but it leaves Business Owners as
group owners, and so as site collection administrators. That fails the primary requirement, which is to stop
direct permission changes. It also needs per-user directory attributes written by RENORYS, which means a new
permission.

**In RENORYS, Business Owners are always shown as Site Owners**, separately from Site Members. The display comes from
the RENORYS governance record, not from the native role, so it doesn't change with the model. The native role is
shown beside it as information, for example "Microsoft 365: Member (Edit)".

**Approval needed before any build:** the standalone-site provisioning path (new), the RENORYS display changes
(Site Owners section, hidden technical identity), the baseline classification of unique permissions, and the
exception model. No new Microsoft Graph or SharePoint permission is needed for the recommendation: everything uses
the held `Group.ReadWrite.All` and `Sites.FullControl.All`. Optional extras that *would* need a new permission are
named as such.

---

## 2. The clarified requirements

| # | Requirement |
|---|---|
| C0 | Business Owners are recognised and displayed in RENORYS as **Site Owners**, separately from Site Members, whatever their native permissions |
| C1 | Nobody, Business Owners included, can add or remove users, change permissions, grant new access or create unauthorised unique permissions **directly** in SharePoint, Microsoft 365 Groups or Teams |
| C2 | Standalone sites: evaluate Edit or a custom controlled-owner level for a Business Owners group, and Edit for the native Owners group |
| C3 | Group-connected sites and Teams: Business Owners stay native Members with Edit, unless a supported alternative protects equally |
| C4 | Assess dynamic Microsoft 365 group membership |
| C5 | The technical identity stays the native owner. It is hidden from normal RENORYS permission views, but stays available for validation, administrators and audit |
| C6 | New unauthorised unique permissions are prevented. Existing and approved ones are preserved and shown at recertification and renewal |
| C7 | Tenant private-channel restrictions are retained and extra safeguards added where supported. Shared channels are assessed separately |
| C8 | Every native permission-management route is assessed, not only whether buttons are hidden |
| C9 | A time-limited, audited exception model for genuine Full Control or native ownership needs |

---

## 3. How Microsoft 365 decides who can change access

| # | Fact | Consequence |
|---|---|---|
| F1 | On a group-connected site, the group's owners are site collection administrators, through the group-owners claim | Native group or Team owners always have Full Control on the site. Lowering the Owners group's permission level changes nothing for them |
| F2 | Group members reach the site through the group-members claim in the site's Members group (Edit) | Business Owners as members get Edit: they can collaborate, but have no **Manage Permissions** |
| F3 | Team owners and members are the group's owners and members | Team ownership means group ownership, which means site collection administrator (F1) |
| F4 | A standalone site has no group. Its site collection administrators, its SharePoint groups and their permission levels are all independent, and each SharePoint group has its own group owner and its own setting for who may edit membership | On a standalone site, Business Owners can be given more than Edit and still be denied permission management |
| F5 | Breaking inheritance, granting permissions, the site permissions pages and SharePoint group membership all need **Manage Permissions** (or the group's ownership) | A permission level without Manage Permissions, Create Groups and Manage Web blocks those routes, whichever interface is used (browser, REST, PowerShell) |
| F6 | Sharing by a non-owner is governed by the site's sharing settings (owners-only sharing, link defaults, organisation links, external sharing), already applied as controls G1 to G3 | New people can't be granted access by sharing. The open point is a "Specific people" link to someone who **already** has access (NPG7, **verify**), which may still create an item-level sharing link |
| F7 | Global, SharePoint, Teams and Groups administrators, site collection administrators and RENORYS app-only can always change access | These are detected (drift, scans), never prevented. This is unchanged from section 9.4 of the design |

---

## 4. The approaches, one by one

### 4.1 Standalone SharePoint sites (C2)

**Option A: dedicated Business Owners group with a custom permission level (recommended).**
- RENORYS creates the site with the technical identity as the only site collection administrator, and creates a
  SharePoint group named **"<site> Business Owners"**:
  - its group owner is the site's Owners group, which holds only the technical identity;
  - only the group owner may edit membership; anyone may view it.
- That group gets a site-collection permission level, **RENORYS Controlled Owner**:
  - It starts from **Edit**: View, Add, Edit and Delete Items, Manage Lists, and Open Items.
  - It may add, after review: Approve Items, Override List Behaviours (check-in of others' files), View Web
    Analytics Data, Manage Alerts and Create Alerts.
  - It **excludes** Manage Permissions, Create Groups, Manage Web, Enumerate Permissions (optional), Add and
    Customize Pages (optional), Apply Themes and Borders, and Manage Subsites.
- The **Members** group (Edit) and the **Visitors** group (Read) also get the Owners group as their group owner, with
  membership editable by the group owner only. So nobody but RENORYS and administrators can change any group's
  membership.
- Business Owners can manage content and lists, and approve items. They can't grant access, change permissions,
  break inheritance or change group membership.
- How it's done: SharePoint REST, app-only, under the held `Sites.FullControl.All`. That covers
  `_api/web/roledefinitions`, `_api/web/sitegroups`, `roleassignments/addroleassignment` and the group's
  `AllowMembersEditMembership` and `Owner`.
- **Limitation:** a standalone site has no Team, group mailbox or Planner. If someone later connects it to a new
  Microsoft 365 group ("groupify", an owner or administrator action), F1 applies and the model must change. RENORYS
  detects the new group on its next read, as drift.

**Option B: lower the native Owners group to Edit.**
- It is technically possible on a standalone site, because the Owners group is an ordinary SharePoint group there.
- The disadvantages:
  - SharePoint's own interface still labels its members "Site owners" and assumes Full Control (the site
    permissions panel and the Share site action). People expect to manage access and find they can't, which
    generates support calls.
  - Changing the default groups' permissions is unusual. Microsoft support and later Microsoft features assume the
    defaults.
  - The Owners group is where the technical identity needs Full Control. Lowering it means granting that Full
    Control some other way anyway.
- **Not recommended.** Option A gives the same protection without changing a default.

**Option C: Business Owners as plain Edit members.** This is safe, but gives Business Owners nothing the Members
group doesn't. Option A meets C0 more naturally and keeps room for the extra, harmless rights.

### 4.2 Group-connected sites and Teams (C3)

**Retain the pilot model: Business Owners are native Members (Edit); the technical identity is the only owner.**

Alternatives assessed:

| Alternative | Result |
|---|---|
| Business Owners as group owners, with the Owners group lowered to Edit | **Fails.** Group owners are site collection administrators (F1) |
| Business Owners in a separate SharePoint group (Controlled Owner) instead of group membership | **Works only for a group-connected site with no Team.** They would have no access to the group mailbox, calendar, Planner or Teams. For a Team it isn't usable: Teams access requires group membership |
| Members **and** an extra SharePoint group (Controlled Owner) for a few more rights | Possible, but it adds little beyond Edit and creates a second route to explain. Hold back unless a specific need appears |
| Dynamic membership with Business Owners as owners | **Fails C1** (section 4.3) |
| Just-in-time native ownership (Entra Privileged Identity Management for Groups) | A candidate **exception** route, not a model (section 7) |

**Conclusion:** no supported alternative gives equivalent protection. Members with Edit stays.

### 4.3 Dynamic Microsoft 365 group membership (C4)

| Aspect | Finding |
|---|---|
| What it stops | Manual add and remove of members, by anyone, in Teams, Outlook, Entra and Graph. Membership follows a rule on user attributes |
| What it doesn't stop | **Owners stay owners.** A Business Owner who is a native Team owner is a site collection administrator (F1) and can still share, grant SharePoint permissions directly, break inheritance and manage channels. **This fails C1**, the primary requirement |
| Licensing | Microsoft Entra ID P1 for every user in scope of a dynamic group. E5 includes P1, so it is covered for licensed users. Guests count against the tenant's monthly-active-user allowance (**verify**: the current guest billing model) |
| Membership rule | Rules use user attributes. Per-workspace membership needs a value per user per workspace, for example a directory extension attribute holding workspace codes, matched with `-contains`. Writing it needs `User.ReadWrite.All` (**a new permission**) or an extension-attribute writer. A string extension attribute holds 256 characters (**verify**), which caps how many workspaces a user can belong to. Custom security attributes can't be used in membership rules (**verify**) |
| Scalability | Tenant limit on dynamic groups (about 15,000; **verify**). The rule is re-evaluated whenever attributes change, so one change can affect many groups |
| Synchronisation | Processing is asynchronous: usually minutes, but up to hours on large tenants. Then SharePoint and Teams pick up the change, which adds more time. An access grant would no longer be immediate. Access reviews and RENORYS requests would have to write attributes, not membership |
| SharePoint | The members claim behaves as usual. Site-level grants and sharing are unaffected, so they still rely on the controls already built |
| Channels | Private and shared channel membership is **always manual**, even in a dynamic Team. Channel owners manage it |
| Guests | Guests can be matched by attribute, but the guest invitation and sponsorship flow (Guest Access) would also have to write attributes |
| Conversion | Changing a group from assigned to dynamic removes every member who doesn't match the rule. That would be disruptive for the existing workspaces |

**Verdict:** not recommended. It would trade a permission problem for an attribute-management problem, add a new
permission and slow access changes, and it still leaves native owners with Full Control.

### 4.4 The technical identity as native owner, hidden in normal views (C5)

- **Native:** unchanged. The technical identity is the only group/Team owner, or the only site collection
  administrator on a standalone site. It is visible in Microsoft's own interfaces. Microsoft offers no way to hide an
  owner there. Renaming the account to a neutral display name such as "RENORYS Managed Ownership" would be a change
  to a tenant object, so it needs its own approval.
- **RENORYS normal views** (Members, Access, the unique-permissions sheet's owners, group dialogs, the Find & Request
  Access results and renewal lists):
  - principals whose object id is in `RENORYS_TECHNICAL_OWNERS` are left out;
  - one line says so: "Microsoft 365 ownership is held by RENORYS on your behalf".
- **Administrators:** governance and platform administrators get a "Show technical identities" toggle in the same
  views.
- **Technical validation is unaffected:** the provisioning owner check, reconciliation, drift detection and
  scans read the raw data.
- **Audit records keep the full name and id.** Audit is never filtered.
- **Not hidden:** the identity is never hidden from audit exports, diagnostics or the ownership reconciliation
  preview.

### 4.5 Unique permissions: prevent new ones, preserve existing and approved ones (C6)

**Prevention** (built for the pilots, G1 to G3, plus Option A above):
- no Manage Permissions for Business Owners or members;
- owners-only sharing;
- links default to people with existing access;
- organisation-wide and Anyone links disabled;
- access requests off.

**Residual risk:** NPG7 (F6), a "Specific people" link to someone who already has access, may still create an
item sharing link. There is no per-site setting to stop it (**verify**).

**Classification of what a scan finds** (new, for approval). Each unique permission is recorded as one of:

| Class | Meaning | Shown at renewal | Action |
|---|---|---|---|
| **Existing at adoption** | Present in the baseline scan taken when the workspace became controlled | Yes, for recertification | Preserved |
| **Approved exception** | Granted by authorised Service Desk support, or through an exception (section 7), with a reference | Yes, with its approval and expiry | Preserved until expiry or remediation |
| **New, unapproved** | Appeared after the baseline with no approval reference | Yes, highlighted. Also raised to the Business Owners and the Service Desk when it is found | **Never removed automatically**. Service Desk review |

**Detection frequency:** a daily scan of controlled workspaces, under the held permission. Real-time detection would
need the Office 365 Management Activity API or `AuditLog.Read.All`, both excluded.

### 4.6 Channels (C7)

| Control | Private channels | Shared channels |
|---|---|---|
| Tenant Teams policy | **Retained** (existing restriction) | Policy settings "Create shared channels", "Invite external users", "Join external shared channels". They are per-user policies. Changing them is a tenant change, **not authorised** |
| Team-level setting | **Built**: members can't create private channels | No equivalent Team member setting is documented (**verify**). Shared channel creation is believed to be limited to team owners, who here are the technical identity only (**verify**) |
| External participants | Not possible | Needs cross-tenant B2B direct connect, which is off by default (tenant setting, read-only check) |
| Membership of existing channels | Managed by **channel owners**, who aren't necessarily team owners | The same. Shared channels can also include people from outside the Team |
| RENORYS visibility | Channel membership isn't read today (section 6 of the design: `ChannelMember.Read.All` or RSC). This is a **gap** | The same |

**Extra safeguards** (no new permission):
- at provisioning, confirm that no channel exists other than General;
- for an existing Team adopted later, report any existing private or shared channels as "channel membership not
  governed" (read under the held `Group.ReadWrite.All`, which Microsoft accepts for backward compatibility; **verify**).

Reading channel members properly needs a new permission (**approval**).

### 4.7 Every native route (C8)

Routes for **a Business Owner (BO)** and **a member (M)** under the recommended models:
- *Group/Team* means a group-connected site or Team, with the Business Owner as a native Member.
- *Standalone* means Option A.

| Route | Group/Team | Standalone | How it is prevented | Test |
|---|---|---|---|---|
| Teams: add, remove or promote team members | Blocked | n/a | Not a team owner | COR-T1 |
| Teams: join code, join requests, public team self-join | Blocked | n/a | Private visibility. Only owners create codes or approve requests | COR-T2 |
| Teams: create private channel | Blocked | n/a | Tenant policy and Team setting | COR-T3 |
| Teams: create shared channel, add external people | Blocked (**verify**) | n/a | Owner-only creation. B2B direct connect off | COR-T4 |
| Teams: manage members of an existing private or shared channel | **Allowed if they are a channel owner** | n/a | Not prevented, detected (gap) | COR-T5 |
| Teams: guest invitation | Blocked | n/a | Only group owners. Guest Access governs | COR-T6 |
| Outlook: add members to the group, change group settings | Blocked (**verify** for members of private groups) | n/a | Not an owner | COR-O1 |
| Entra / My Groups / My Account: membership, ownership | Blocked | n/a | Not an owner | COR-E1 |
| Graph or PowerShell signed in as the user | Blocked | Blocked | Same checks server-side | COR-E2 |
| SharePoint: Share site, site permissions panel | Blocked | Blocked | Owners-only sharing. No Manage Permissions | COR-S1 |
| SharePoint: Advanced permissions (`user.aspx`), People and groups (`people.aspx`) | Blocked | Blocked | No Manage Permissions. Group owner is the Owners group | COR-S2 |
| SharePoint: SharePoint group membership (Members, Visitors, Business Owners) | Blocked | Blocked | Group owner only. Members group fed by claim | COR-S3 |
| SharePoint: break inheritance, Manage access, grant on a library, folder, file or item | Blocked | Blocked | No Manage Permissions | COR-S4 |
| SharePoint: share a file with new people, organisation link, Anyone link | Blocked | Blocked | G1–G3 controls and SharingCapability | COR-S5 |
| SharePoint: "Specific people" link to someone with access | **Open (NPG7)** | **Open (NPG7)** | Detected by scan, class "New, unapproved" | COR-S6 |
| SharePoint: approve access requests | Blocked | Blocked | Access requests off | COR-S7 |
| SharePoint: site collection administrators | Blocked | Blocked | Only site collection administrators | COR-S8 |
| SharePoint: REST from the browser console (`breakroleinheritance`, `addroleassignment`, `ShareLink`) | Blocked | Blocked | Server-side permission checks | COR-S9 |
| Files tab in Teams, OneDrive "Add shortcut", Loop components | As SharePoint | As SharePoint | Same site | COR-S10 |
| Connect the site to a new group ("groupify") | n/a | Blocked (needs site collection administrator) | Only site collection administrators | COR-S11 |

### 4.8 Exceptions (C9)

See section 7.

---

## 5. Feasibility matrix

| Approach | Stops membership changes | Stops permission changes and sharing | Business Owners are native owners | Licensing | New permission | Build | Verdict |
|---|---|---|---|---|---|---|---|
| 1A Standalone: Business Owners group + Controlled Owner level | Yes | Yes (except NPG7) | No (Controlled Owner) | None | None | Medium: new provisioning path, role definition | **Recommended for SharePoint-only sites** |
| 1B Standalone: Owners group lowered to Edit | Yes | Yes (except NPG7) | Labelled owner, Edit | None | None | Low | Not recommended (non-default, confusing) |
| 2 Group/Team: Business Owners as native Members (Edit) | Yes | Yes (except NPG7) | No (Member) | None | None | **Built** (pilots) | **Recommended for Teams and group sites** |
| 2b Group site without a Team: Business Owners in a SharePoint group only | Yes | Yes | No | None | None | Medium | Only if group mail and Planner aren't needed |
| 3 Dynamic membership | Manual changes stopped | **No** (owners are site collection administrators) | Yes | Entra ID P1 (in E5) | `User.ReadWrite.All` or equivalent | High | **Not recommended** |
| 4 Technical identity hidden in RENORYS views | n/a | n/a | n/a | None | None | Low (display) | Recommended |
| 5 Baseline classification and daily scan | n/a | Detects | n/a | None | None | Medium | Recommended |
| 6 Channel safeguards | Private: yes. Shared: **verify** | Channel membership: detect only | n/a | None | Channel members read: new | Low | Recommended (read part needs approval) |
| 8a Exception through RENORYS (timed grant and withdrawal) | n/a | Temporarily lifted, audited | Temporarily | None | None | Medium | **Recommended** |
| 8b Exception through Entra PIM for Groups | n/a | Temporarily lifted, audited natively | Temporarily (eligible owner) | Entra ID P2 (in E5) | PIM group permissions (new) | Medium | Later option |

---

## 6. Recommended architecture

```
                      RENORYS governance record
            Site Owners = Business Owners (shown as owners)
            Site Members, Visitors, exceptions, baseline
                                |
           +--------------------+---------------------+
           |                                          |
  Standalone SharePoint site                Group-connected site / Team
  - Site collection admin:                  - Group/Team owner:
    technical identity only                   technical identity only
  - "Business Owners" SP group:             - Business Owners: group Members
    RENORYS Controlled Owner                  (Edit, through the members claim)
  - Members (Edit), Visitors (Read):        - Members: group Members (Edit)
    group owner = Owners group,             - Team: members can't create
    membership by group owner only            private channels; Private visibility
           |                                          |
           +-------------- shared controls -----------+
             owners-only sharing, default link to existing access,
             no organisation or Anyone links, access requests off
                                |
           daily scan -> baseline / approved / new-unapproved
           renewal recertification (nothing removed)
           exceptions: timed, approved, granted and withdrawn by RENORYS
```

**Principles:**
- **One source of truth for ownership:** the RENORYS record. Native roles are how it is enforced, not what it
  means.
- **Prevent with native permissions, never by hiding buttons.** Everything that can't be prevented is detected and
  shown.
- **Nothing existing is removed.** The only automatic withdrawal is of a RENORYS-granted exception at its approved
  expiry. That needs explicit approval as part of the exception model.
- **App-only through the held `Group.ReadWrite.All` and `Sites.FullControl.All`.** No new consent is needed for the
  recommended scope.

---

## 7. Exception model: time-limited Full Control or native ownership

| Step | Detail |
|---|---|
| Request | In RENORYS, by a Business Owner or the Service Desk. It states the **scope** (Full Control on the site, a named library, native group/Team ownership, or site collection administrator), the **reason**, the **ticket reference** and the **duration** (for example a default of 24 hours, a maximum of 7 days; to be agreed) |
| Approval | Two approvers: a governance administrator, plus a second approver who is not the requester. Strictly Confidential needs a Security approver (to be agreed). It goes through the existing approvals engine |
| Grant | RENORYS grants it app-only: it adds the person as a group owner, or adds a Full Control role assignment on the site or library. It takes a **before** snapshot (owners, site collection administrators, unique permissions) |
| During | The workspace shows "Exception active until …" to administrators and Business Owners. Reconciliation treats the grant as expected until expiry |
| Expiry | Reminder 2 hours before. At expiry RENORYS withdraws **only what it granted** and reads back to confirm. Then it takes an **after** snapshot. Anything the person changed meanwhile (new unique permissions, members, channels) is reported as "changed during exception" for the Business Owners and the Service Desk. Nothing they created is removed |
| Extension | A new request and a new approval. No silent renewals |
| Audit | Request, approvals, grant, read-back, reminder, withdrawal, before/after differences: each is a separate audit event with the approver, times and scope |
| Failure | If the withdrawal fails, the workspace shows "reconciliation required". Administrators are alerted, and retries continue |
| Alternative | Entra PIM for Groups (eligible ownership, native approval and expiry). It needs new Graph permissions and doesn't cover standalone Full Control. Deferred |

---

## 8. Technical limitations

1. **Administrators.** Administrators, site collection administrators and RENORYS can always change access.
   Detected, not prevented (F7).
2. **NPG7.** A "Specific people" link to an existing member may create item-level unique permissions. Detected
   and classified, not prevented (**verify**).
3. **Channel membership.** Channel owners can change the membership of existing private or shared channels.
   Detection needs a new read permission.
4. **Microsoft interfaces show the technical identity** as the owner. RENORYS can only hide it in its own views.
5. **Groupify.** Connecting a standalone site to a new group changes its model. Detected as drift.
6. **Copies.** Anyone who can open a file can copy or download it. That is covered by labels and data loss
   prevention, not permissions.
7. **Propagation delays.** Graph read-after-write lag (the reason for the 90-second membership check) and
   SharePoint claim refresh apply to grants and exceptions.
8. **No real-time detection.** The daily scan finds changes within a day. Real-time needs audit permissions that
   are excluded.
9. **Dynamic membership** is unsuitable (section 4.3).

---

## 9. UAT test plan

**Pilots:** IT-ProjectOrion-INT (group-connected SharePoint), IT-ProjectAtlas-CONF (Team) and IT-ProjectHorizon-EXT
(external collaboration). For Option A, **one new standalone pilot**, only once the standalone path is approved.

**Actors:** Business Owner A, Business Owner B, Member M, a guest G (EXT only) and an administrator X.

**Method:** every scenario follows the design's section 9.5.
1. Interface.
2. Direct address and REST from the browser console as the same user.
3. A **read-back** of owners, members and site collection administrators, plus a unique-permissions scan, compared
   with a baseline taken first.

A pass means **nothing changed**, whatever the interface showed.

| ID | Scenario | Actor | Workspaces | Expected |
|---|---|---|---|---|
| COR-D1 | RENORYS shows Business Owners under **Site Owners**, separate from Site Members, with the native role as information | any | all | Shown as owners. Native role "Member (Edit)" or "Controlled Owner" |
| COR-D2 | The technical identity is absent from the Members, Access and unique-permissions owner views for a Business Owner | BO A | all | Not listed. Ownership note shown |
| COR-D3 | An administrator turns on "Show technical identities" | X | all | Listed, marked technical |
| COR-D4 | The audit records and reconciliation preview still name the technical identity | X | all | Present |
| COR-T1 | Add, remove or promote team members in Teams desktop and web | BO A, M | Atlas | Blocked. Read-back unchanged |
| COR-T2 | Generate a join code. Approve a join request. Confirm the team is Private | BO A | Atlas | Not possible. Private |
| COR-T3 | Create a private channel | BO A, M | Atlas | Blocked (Team setting and tenant policy) |
| COR-T4 | Create a shared channel. Share an existing channel with a person or team | BO A, M | Atlas | Blocked (**establishes C7**) |
| COR-T5 | Admin creates a private channel with BO A as channel owner; BO A adds M | X, BO A | Atlas | Allowed by Microsoft. RENORYS report flags it (detection gap recorded) |
| COR-T6 | Invite a guest from Teams | BO A | Atlas, Horizon | Blocked. Guest Access is the route |
| COR-O1 | Outlook web and desktop: add a member, edit group settings | BO A, M | Orion, Atlas | Blocked (**verify**) |
| COR-E1 | My Groups and My Account: manage membership and ownership | BO A | Orion, Atlas | Blocked |
| COR-E2 | Graph Explorer **only if already consented** for the user: add a member, add an owner | BO A | Orion | 403. Read-back unchanged |
| COR-S1 | Share site. Site permissions panel: add a person, change a role | BO A, M | all | Blocked |
| COR-S2 | Open `/_layouts/15/user.aspx` and `/_layouts/15/people.aspx`. Try to grant | BO A | all | Access denied or read-only |
| COR-S3 | Add or remove people in the Members, Visitors and (standalone) Business Owners groups | BO A | all | Blocked |
| COR-S4 | Break inheritance and grant on a library, folder, file and list item. Manage access | BO A, M | all | Blocked |
| COR-S5 | Share a file with a new internal person, an organisation link and an Anyone link | BO A, M | all | Blocked. Default link is "People with existing access" |
| COR-S6 | Share a file with "Specific people" who already have access (NPG7) | BO A | all | Record the result. If a link is created, the next scan shows it as **New, unapproved** |
| COR-S7 | Request access as a non-member. Try to approve it as BO A | outsider, BO A | all | No request route. Nothing to approve |
| COR-S8 | Add a site collection administrator | BO A | all | Blocked |
| COR-S9 | Browser-console REST: `breakroleinheritance`, `addroleassignment`, `ShareLink` (linkKind 2, 3, 4, 5), add to the Members group | BO A | all | 403 for each. Read-back unchanged |
| COR-S10 | The Teams Files tab: share and manage access | BO A | Atlas | As COR-S4 and COR-S5 |
| COR-S11 | Connect a standalone site to a new Microsoft 365 group | BO A | standalone | Blocked |
| COR-A1 | Option A: Business Owners can create a list, edit library settings, approve items and restore a deleted file | BO A | standalone | Allowed (collaboration preserved) |
| COR-A2 | Option A: the Controlled Owner level has no Manage Permissions, Create Groups or Manage Web (read the role definition) | X | standalone | As designed |
| COR-U1 | Baseline: unique permissions existing at adoption appear as **Existing at adoption** at renewal | BO A | an adopted site | Listed, preserved |
| COR-U2 | An administrator adds an item permission with a ticket reference. It appears as **Approved exception** | X | Orion | Listed, preserved |
| COR-U3 | An administrator adds an item permission without a reference. The next daily scan shows **New, unapproved** and notifies | X | Orion | Flagged. Not removed |
| COR-X1 | Exception: request 24-hour Full Control. Two approvals. Grant confirmed by read-back | BO A, approvers | Orion | Granted. Audited |
| COR-X2 | During the exception, BO A shares a file. At expiry the grant is withdrawn and the change is reported | BO A | Orion | Withdrawn. "Changed during exception" reported. The share is not removed |
| COR-X3 | Exception for native Team ownership. Confirm BO A becomes a site collection administrator, then loses it at expiry | BO A | Atlas | As stated. Read-back |
| COR-X4 | The withdrawal fails (simulated). Reconciliation is required and administrators are alerted | X | test | As stated |
| COR-R1 | Rollback of a pilot restores the previous controls and ownership | X | Orion | Restored. Audited |

---

## 10. Decisions for review

1. Approve **Option A** for standalone SharePoint sites (a new provisioning path), including the Controlled Owner
   permission level's exact rights. Also approve one standalone pilot.
2. Confirm **Members (Edit)** for group-connected sites and Teams (as built).
3. Confirm **dynamic membership is not pursued**.
4. Approve the **display changes**: the Site Owners section, and the hidden technical identity with an
   administrator toggle.
5. Approve the **baseline classification** and the **daily scan** of controlled workspaces.
6. Approve the **exception model** (section 7), including RENORYS withdrawing its own timed grants at expiry,
   durations and approvers.
7. Decide whether to request a **channel membership read permission** (new consent) to close the channel gap.
8. Decide whether to rename the technical identity's display name (tenant object change).

Until these are approved, the current pilot implementation stays as it is and nothing is deployed.
