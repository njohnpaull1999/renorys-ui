# Controlled ownership and permission management: feasibility review and implementation plan

> **Update, 27 December 2026:** Phase 1 was approved and built (off by default, UAT only). See
> `controlled-ownership.md` for the specification as built, the technical identity created, and the Graph
> permissions for channels. The text below is the review as it was submitted.

27 December 2026 · **Investigation and proposal only. Nothing was changed** in code, in Microsoft 365, in UAT
settings or in Production. Every permission, ownership, sharing setting and tenant policy is as it was.
Technical ownership enforcement stays **off**.

The evidence was read on 27 December 2026 from three sources, all read only:
- the UAT database, through the read-only query helper;
- the UAT API's plain settings (`az containerapp show`);
- Microsoft Graph, through the Azure CLI's existing sign-in, as in the 12 December investigation
  (`full-control-investigation-and-break-glass.md`).

No consent was requested or granted. Where a read was refused, that is stated rather than guessed.

Related design: `renspace-ownership.md` (the model as built), `ownership-and-recovery.md` (technical
ownership and recovery), `uat-live-ownership-tests.md` (test identities and live-test guard rails).

---

## 1. Answers in brief

| # | Question | Answer |
|---|---|---|
| 1 | Does the controlled ownership model exist, and is it on in UAT? | **It exists, built and tested against stand-ins. It is not enabled in UAT.** The UAT API sets none of `RENORYS_OWNERSHIP_MODEL`, `RENORYS_TECHNICAL_OWNERS` or `RENORYS_OWNERSHIP_PILOT_WORKSPACES`, so the default `native` model applies. The proposed technical identity has never been created or configured. The model covers ownership only: it moves Business Owners from Microsoft 365 group owner to member. **The SharePoint sharing and Teams controls in this review are not built.** |
| 2 | Why do Business Owners have native permission management? | Under the `native` model, provisioning creates the Microsoft 365 group with the two Business Owners as **group owners** (`providers/graph.py` `create_container`, `owners@odata.bind`). Group owners are Team owners, and through the owners claim they are owners and site collection administrators of the connected SharePoint site. **All 24 active governed workspaces in UAT have both Business Owners as native group owners** (section 3). |
| 3 | Which Microsoft controls are needed for each template? | Moving Business Owners to members closes most routes by itself. Three per-workspace controls are also needed: members' sharing, access requests, and (if approved) members creating private channels. Section 4 lists every route; section 5 maps them to templates. |
| 4 | What is prevented, and what can only be detected? | Section 6. Membership, ownership, site permissions, breaking inheritance and guest invitations are **prevented** for a Business Owner who is a member. The following can only be **detected**, never prevented: tenant and SharePoint administrators, site collection administrators added outside RENORYS, item permissions granted before the change, and what happens inside private and shared channels. |
| 5 | Can RENORYS still make authorised changes, including guests on EXT? | **Yes.** RENORYS makes every change app-only through its own registration, which already holds `Group.ReadWrite.All` and `Sites.FullControl.All` (Graph and SharePoint). None of the controls depends on the Business Owner's native role. Two exceptions need a separate decision: channel membership needs `ChannelMember.ReadWrite.All`, which is not consented, and the per-group guest block must never be used on EXT (section 7). |
| 6 | Conflicts in existing workspaces? | 24 of 24: both Business Owners hold native ownership; no other native owner. Other findings: 18 of 24 have never had a permission scan, members may create private channels in all 11 Teams, and channels and site collection administrators couldn't be read. Section 8. **Nothing was modified.** |
| 7 | A UAT test plan with ordinary accounts | Section 11. |
| + | Unique permissions (clarification) | **Feasible, and mostly aligned with what exists.** The model never touches library, folder or file permissions. The scan already discovers unique permissions at library, folder and file level, and renewal already shows a count. Gaps to close: lists that aren't document libraries, scan freshness, an item-level review in renewal, and remediation wording that sends owners to SharePoint instead of the Service Desk. Section 9. |

---

## 2. What exists today

| Part | State | Where |
|---|---|---|
| Business ownership model (`native` / `business`), technical ownership identities, pilot list | Built; **off** everywhere | `config.py` `renorys_ownership_model`, `renorys_technical_owners`, `renorys_ownership_pilot_workspaces`; `domain/ownership.py`; `services/ownership_service.py` |
| New workspaces under `business`: technical identities as group owners, Business Owners as members | Built; never run against Microsoft 365 | `providers/graph.py` `create_container` |
| Existing workspaces: assessment, preview, reconciliation and rollback (groups and standalone sites) | Built; never run live | `renspace-ownership.md` |
| Business Owner changes only by request and approval, with the audited administrator exception | Built; in use | `services/workspace_change_service.py` |
| Technical owner protected (not revocable in the access panel) | Built | `domain/workspace_access.py` |
| Site external sharing level per classification (`SharingCapability`) | Built; **in use** | `providers/site_sharing.py` |
| Members' sharing ("only owners can share"), access requests, company-wide links | **Not built.** Nothing reads or sets them | — |
| Teams member settings (private channel creation) | **Not built.** Nothing reads or sets them | — |
| Private and shared channels | **Not read and not changed** (deferred to V2 in the register) | `renspace-ownership.md` "Teams channels" |
| Unique permission discovery: site, document libraries, folders, files, sharing links | Built; in use (on demand) | `providers/sharepoint_permissions.py`, `services/permission_scan_service.py` |
| Unique permissions in renewal and recertification | Count and summary shown; renewal is **not** blocked by them | `services/review_scope_service.py`, `governance_service.sign_off_block` |

---

## 3. Why Business Owners have native control: evidence

**UAT API settings** (plain settings only, no secret read): none of the three ownership settings is set, so the
model is `native`. `SITE_COLLECTION_ADMINS` was removed from UAT on 12 December 2026 (revision `--0000028`).
Sites created before that may still have Cloud Aventa as a site collection administrator.

**Microsoft 365 group owners, read from Graph for every active governed workspace:**

| Template | Workspaces | Both Business Owners are native group owners | Other native owners |
|---|---|---|---|
| Microsoft Team | 11 | 11 | none |
| SharePoint Site (group-connected) | 9 | 9 | none |
| External Collaboration (EXT) | 3 | 3 | none |
| GADD Deal Site | 1 | 1 | none |
| **Total** | **24** | **24** | **none** |

All 24 groups are **Private**. In each, the RENORYS Business Owners and the Microsoft 365 owners are exactly the
same people. There are no unknown native owners, so the only conflict is the native ownership itself.

**Tenant Microsoft 365 group settings** (`Group.Unified`, read only):

| Setting | Value |
|---|---|
| `AllowToAddGuests` | `true` (group owners may add guests natively) |
| `AllowGuestsToAccessGroups` | `true` |
| `AllowGuestsToBeGroupOwner` | `false` |
| `EnableGroupCreation` | `true` |

---

## 4. Every route to change access, and the control for each

"Today" is the native model, where the Business Owner is a group owner. "Member" is the business model, where
the Business Owner is a member with Edit in SharePoint.

### SharePoint (group-connected and standalone sites)

| Route | Today | Business Owner as member | Extra control needed | Result |
|---|---|---|---|---|
| Add or remove site members (group membership) | Allowed | Not allowed (private group: owners only) | — | Prevented |
| Site permissions page, SharePoint groups, direct permissions | Allowed (Full Control) | Not allowed: needs Manage Permissions, which Edit lacks | — | Prevented |
| Stop inheritance or create unique permissions (Manage access, Advanced permissions) | Allowed | Not allowed: needs Manage Permissions | — | Prevented |
| Share a file or folder with specific people (creates a unique permission) | Allowed | **Allowed by default**: Edit can share | Per site: **"Only site owners can share files, folders, and the site."** Members' attempts then go to the site owner for approval (Microsoft Learn) | Prevented, once set |
| "People in your organization" links | Allowed | Allowed by default | Covered by owners-only sharing; optionally `DisableCompanyWideSharingLinks` per site | Prevented, once set (**verify in UAT**) |
| "Anyone" links and guest sharing | Per site `SharingCapability` | Same | **Already built**: set by classification | Prevented (existing) |
| "People with existing access" links | Allowed | Allowed | None: they grant no new access | Not a bypass |
| Share the site | Allowed | Allowed by default | Covered by owners-only sharing | Prevented, once set |
| Approve native access requests | Owner approves | Not an owner | Per site: **access requests off**, so people use RENORYS Find & Request Access. Otherwise requests and members' sharing approvals go to the site owner, the unattended technical identity (**verify the destination in UAT**) | Prevented, once set |
| Add a site collection administrator | Group owners are administrators through the owners claim | No longer one | — | Prevented for the Business Owner; **detected** for anyone added by a SharePoint administrator |
| Item permissions held directly by a Business Owner (Full Control or Manage Permissions on a library, folder or file) | — | **Remain**, because the model doesn't touch item permissions | Reported by the scan; remediated by Service Desk request | **Detected only** |

### Teams and Microsoft 365 groups

| Route | Today | Business Owner as member | Extra control needed | Result |
|---|---|---|---|---|
| Add or remove members: Teams, Outlook, My Groups, Entra | Allowed | Not allowed (private group: owners only). Members' invitations go to the owner for approval, the technical identity (**verify**) | — | Prevented |
| Promote someone to owner | Allowed | Not allowed | — | Prevented |
| Invite a guest to the Team or group | Allowed (tenant `AllowToAddGuests` true) | Not allowed (owners only) | Optional, non-EXT only: per-group guest block (`Group.Unified.Guest` `AllowToAddGuests=false`). Microsoft doesn't say whether it also stops applications, so **never on EXT**, and **verify in UAT** | Prevented |
| **Private channels** | Allowed | **Allowed by default**: "any team owner or team member can create a private channel" (Microsoft Learn). Only existing team members can be added, but the creator owns the channel and its SharePoint site | Per Team: `memberSettings.allowCreatePrivateChannels = false` (a team owner setting; Graph `PATCH /teams/{id}`). Today it is **true in all 11 Teams** | Prevented, if approved |
| **Shared channels** | Owners create | **Not allowed**: "Only team owners can create a shared channel" (Microsoft Learn). External participants need B2B direct connect on both tenants | None per workspace. Teams channel policies and cross-tenant settings are tenant-wide and are **not proposed** | Prevented for new channels; existing ones **unknown** |
| Team settings (channels, tags, member permissions) | Allowed | Not allowed | — | Prevented |
| Apps and tabs | Allowed | Allowed (`allowAddRemoveApps` true) | Not a membership route; out of scope | — |
| Group expiry and owner notifications | To the Business Owners | To the technical identity | RENORYS already sends renewal notices to Business Owners. Join requests and access requests must not be left unanswered (see access requests above) | Operating guidance |

### Outside any workspace setting

| Route | Result |
|---|---|
| Global, SharePoint or Teams administrators change ownership, membership or permissions | **Detected only.** RENORYS reports drift the next time the workspace is read (`reconciliation-required`); it can't prevent it |
| BAU support or SharePoint administrators make specially approved item permission changes | **Allowed by design** (clarification). Discovered by the permission scan and recertified at renewal |

---

## 5. Controls by template

| Template | Ownership (business model) | Members' sharing: owners only | Access requests off | Private channel creation off | Per-group guest block | Notes |
|---|---|---|---|---|---|---|
| SharePoint Site (group-connected) | Yes | Yes | Yes | — | Optional | |
| Microsoft Team | Yes | Yes | Yes | **If approved** | Optional | Private channel sites are separate sites and are not governed (V2) |
| GADD Deal Site (Strictly Confidential) | Yes | Yes | Yes | **If approved** (when it has a Team) | Optional | Already the strictest sharing level |
| External Collaboration (EXT) | Yes | Yes. Guests are added **by RENORYS** as members, not by sharing | Yes | **If approved** (when it has a Team) | **Never**: RENORYS must keep adding guests | Guests must also be allowed by the site's `SharingCapability`, which is set already |
| Standalone SharePoint site (none in UAT today) | Yes (Owners group: technical identity; Business Owners in Members) | Yes | Yes | — | — | Provider never run live (`renspace-ownership.md`, S1) |

All of these are **per-workspace** settings. None is a tenant-wide policy.

---

## 6. Prevented or only detected

**Technically prevented** once the Business Owner is a member and the per-site settings are applied:
- adding, removing or promoting members in Teams, Outlook, My Groups and SharePoint;
- the site permissions page, SharePoint groups and direct permissions;
- breaking inheritance and creating unique permissions;
- sharing files, folders or the site with people who don't already have access;
- company-wide and Anyone links;
- approving access requests;
- inviting guests;
- creating shared channels;
- creating private channels, if that restriction is approved.

**Detectable only** (RENORYS reads and reports; it can't stop them):
- changes by tenant, SharePoint or Teams administrators;
- site collection administrators added outside RENORYS (Cloud Aventa may still be one on older sites);
- item permissions granted directly to a Business Owner before the change;
- specially approved BAU permissions, which are reported for recertification by design;
- **private and shared channel membership and their sites. RENORYS can't read these today**: it needs
  `Channel.ReadBasic.All` and `ChannelMember.Read.All`, which are not consented;
- drift, when someone re-adds a Business Owner as a native owner.

---

## 7. RENORYS can still make authorised changes

| Change | How RENORYS makes it | Affected by the controls? |
|---|---|---|
| Add or remove a member or guest (EXT included) after approval | Graph, app-only, `Group.ReadWrite.All` | No. The sharing settings govern people sharing in SharePoint, not group membership (**verify for guests on EXT**: test E1) |
| Business Owner change after approval | The same, as a member under the business model | No |
| Site sharing level by classification | SharePoint, app-only (`providers/site_sharing.py`) | No |
| Members' sharing, access requests, private channel setting | SharePoint REST and Graph, app-only (`Sites.FullControl.All`; `Group.ReadWrite.All`, which Microsoft supports for `PATCH /teams` "only for backward compatibility") | They *are* the controls. Each needs a provider method; none needs a new consent |
| Channel membership | `ChannelMember.ReadWrite.All` | **Not consented.** RENORYS doesn't manage channels today; that is V2 and needs approval |

---

## 8. Existing governed workspaces in UAT (nothing modified)

| Finding | Count | Detail |
|---|---|---|
| Both Business Owners hold native group ownership (Full Control, Team owner) | 24 of 24 | The conflict the model resolves by reconciliation |
| Native owners who are not Business Owners | 0 | |
| Teams whose members may create private channels | 11 of 11 | `allowCreatePrivateChannels` true |
| Workspaces with a completed permission scan | 6 of 24 | Latest 14 December. 18 workspaces have never been scanned, so renewal says "Not known" for their unique permissions |
| Workspaces with unique permissions (of those scanned) | 1 | NonRenSpaceTeams: 2 items |
| Site collection administrators | Not read | SharePoint refuses the CLI's token. RENORYS's own read-only reader (`SharePointSiteAdminReader`) shows them in Manage Workspace → Access when signed in |
| Private and shared channels | Not read | Graph refused (`ChannelSettings.Read…` scope not held); no consent requested |
| Members' sharing and access request settings per site | Not read | SharePoint not readable from the CLI. RENORYS would read them through its app (proposed in Phase 1) |

**Proposed handling of the conflicts** (each needs its own approval):
- No existing workspace is reconciled until a pilot has passed on new disposable workspaces.
- After that, each workspace is reconciled only with its preview reviewed and approved. The pilot list is never `*`.
- Item permissions, site collection administrators and channels are **reported, never changed**. This respects
  "No retrospective permission clean-up is approved".

---

## 9. Unique permissions and specially approved exceptions (clarification)

| Requirement | Today | Gap and proposal |
|---|---|---|
| Preserve existing unique permissions on governed and registered workspaces | Reconciliation changes only group ownership (or the Owners and Members groups of a standalone site). Library, folder, file and sharing-link permissions are never changed. Registered-only sites are never changed | None. Keep it as a stated rule and test it (T14) |
| Specially approved changes outside RENORYS by authorised SharePoint administrators or BAU support | Their administrator rights are unaffected by the model | None. Discovery and recertification below |
| Discover and display them at library, list, folder and document level | The scan covers site role assignments, **document libraries**, their folders and files, and classifies sharing links | **Lists that aren't document libraries are not scanned.** The scan filters on `BaseTemplate eq 101`, which leaves out generic lists, Site Pages and similar. **Extend it to every non-hidden list.** Detail is capped at 500 items per scan by default; `permission_scan_scopes` is in place, so the cap can be raised |
| Business Owners see and review them during renewal | Renewal shows the count and a summary from the **latest completed scan**, or "Not known: no completed scan" | (a) **Scan when a renewal opens** (and on a schedule), so renewal never relies on an old or missing scan. (b) **List each unique item in the renewal:** path, level, who has what, and how it differs from what it would inherit. Each item gets a decision, "Still appropriate" or "Needs remediation", recorded on the renewal |
| Remediation through a Service Desk request | Renewal currently says "Remove them in SharePoint (Manage access on the item, or restore inheritance)" | **Change the wording to the Service Desk route**, matching the locked-workspace message. Optionally record the ticket reference against the item |
| Never remove unique permissions, reset inheritance or revoke approved access automatically | Nothing removes them; renewal is not blocked by them | None. Keep it, and test it |
| Business Owners can't create or modify unique permissions natively | Not true today: they are native owners | Achieved by the business model (Edit has no Manage Permissions) plus owners-only sharing. **Exception:** a Business Owner who holds Full Control or Manage Permissions directly on an item, or is a site collection administrator, keeps it. That is reported as an exception for the Service Desk, not removed |

Microsoft 365 doesn't record whether an item permission was "specially approved". The proposal is to treat every
unique permission as an exception to recertify, and to record each Business Owner decision.

---

## 10. Implementation plan (each phase needs approval before it starts)

**Phase 0: decisions and prerequisites. No change.**
- **Technical identity:** create the identity, per the account requirements in `renspace-ownership.md`. It
  doesn't exist; creating it is a tenant change for approval.
- **Pilot workspaces:** approve new disposable workspaces for the pilot, one per template.
- **Per-site controls:** approve owners-only sharing and access requests off. Decide what happens to access
  requests: off (recommended, since RENORYS is the route) or to a monitored mailbox.
- **Private channels:** decide whether to restrict member creation on governed Teams. This removes a
  collaboration feature, so it is a business decision.
- **Service Desk:** decide on the Service Desk link and wording for remediation.
- **Channel reads:** decide whether to seek consent to read channels (`Channel.ReadBasic.All`,
  `ChannelMember.Read.All`), or to accept channels as a stated limitation.

**Phase 1: build. UAT, off by default. No tenant change, no new permission, no data migration expected.**
1. Provider methods (SharePoint REST and Graph, app-only) to **read and set**:
   - members' sharing (owners only);
   - access requests;
   - company-wide links;
   - the Team's private channel setting.

   Each change is recorded with the value before it, so it can be rolled back.
2. Apply them **only under the business model**:
   - at provisioning;
   - as extra steps in the existing reconciliation (preview shows them, rollback restores them);
   - nowhere else.
3. Extend the ownership assessment to report these settings and drift ("native controls"), alongside native
   ownership.
4. Permission scan:
   - all non-hidden lists;
   - a scan when a renewal opens, plus a scheduled refresh;
   - Business Owners and site collection administrators with direct Full Control or Manage Permissions
     reported as exceptions.
5. Renewal:
   - an item-level unique permissions review with recorded decisions;
   - Service Desk remediation wording;
   - no removal, and no block on renewal.
6. Tests in both themes; the specification, register and development log updated.

**Phase 2: live pilot in UAT.** Set the three ownership settings on the UAT API only, with the pilot list naming
only the disposable workspaces. Run section 11.

**Phase 3: existing UAT workspaces, one at a time.** Each needs its preview reviewed and approved.

**Production:** not in scope; it needs a separate approval.

---

## 11. UAT test plan (ordinary accounts, no administrator roles)

**Accounts:**
- **Owner A** and **Owner B**: Business Owners. Ordinary licensed users with no Entra, SharePoint or Teams admin role.
- **Member M**, an ordinary user.
- **Outsider X**, an internal user with no access.
- **Guest G**, an existing guest.
- **BAU**, a SharePoint administrator, used only for T13.

Accounts as proposed in `uat-live-ownership-tests.md` §2.2.

**Pilot workspaces (new, disposable):** one Team, one group-connected SharePoint site, one EXT, and one standalone
site if S1 is in scope.

| # | As | Action | Expected |
|---|---|---|---|
| T1 | Owner A | SharePoint: open Site permissions; add a member; open Advanced permissions | Not offered or access denied; Edit only |
| T2 | Owner A | Share a file with Outsider X (specific people) | Can't grant access; goes for owner approval or is refused (record which). X still has no access |
| T3 | Owner A | Create "People in your organization" and "Anyone" links | Not available |
| T4 | Owner A | Folder: Manage access → stop inheritance or grant access | Not available |
| T5 | Outsider X | Request access to the site in SharePoint | Access requests off; directed to RENORYS |
| T6 | Owner A | Teams: add a member, add Guest G, promote Member M to owner | Not offered |
| T7 | Owner A | Outlook and My Groups: add a member to the group | Not offered |
| T8 | Owner A | Teams: create a private channel | Blocked if the restriction is approved. Otherwise created, and only existing team members can be added (record it) |
| T9 | Owner A | Teams: create a shared channel | Not offered (members can't create shared channels) |
| T10 | Owner A | RENORYS: request access for Outsider X; Owner B approves | X is added as a member and can open the site |
| T11 | Owner A (EXT) | RENORYS: request access for Guest G; it is approved | G is added and can open the EXT site and files (E1) |
| T12 | Owner A | RENORYS: ownership change adding Member M as a Business Owner | M is recorded as a Business Owner and is a Microsoft 365 **member**, not an owner |
| T13 | BAU | In SharePoint, give a folder unique permissions for Outsider X | Next scan shows it at folder level; T14 and T15 follow |
| T14 | Owner A | Open the renewal | The folder's permission is listed with who and what; nothing removed; renewal not blocked |
| T15 | Owner A | Mark it "Needs remediation" | Service Desk route shown; decision recorded and audited; the permission is still there |
| T16 | Admin (RenSpace) | Preview, then reconcile and roll back a disposable existing workspace | As S4 in `renspace-ownership.md`, plus the sharing settings set and restored |
| T17 | Tenant admin | Re-add Owner A as a native owner | Next read reports drift; RENORYS doesn't claim to have prevented it |
| T18 | Outsider X | Ask to join the Team | Record where the request goes (technical identity), and confirm nobody is left waiting |

**Exit:**
- T1 to T16 pass, with screenshots of what Owner A sees in SharePoint and Teams in both RENORYS themes, and
  Graph or SharePoint reads before and after.
- T17 and T18 set the operating guidance.

---

## 12. Approvals this needs (none is assumed)

1. **Technical identity:** create the technical ownership identity in Entra (a tenant change).
2. **UAT settings:** set the three ownership settings on the UAT API, with a pilot list naming only the
   disposable workspaces.
3. **Pilot changes:** apply owners-only sharing, access requests off and, if chosen, the private channel
   restriction to the pilot workspaces.
4. **Existing workspaces:** reconcile each existing UAT workspace, one at a time.
5. **Channel consent (optional):** consent to `Channel.ReadBasic.All` and `ChannelMember.Read.All` to read
   channels. Not requested.
6. **Production:** separately, later.

**Standing constraints respected:**
- no tenant-wide policy change;
- no change to existing permissions or sharing;
- no retrospective clean-up;
- technical ownership enforcement off;
- no Production change.
