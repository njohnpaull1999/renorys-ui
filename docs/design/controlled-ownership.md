# Controlled ownership and permission management: Phase 1 specification

27 December 2026 · Branch `feature/information-barriers` · **CloudAventa UAT only. Off by default.**

**Status:**
- Built, with automated tests passing locally.
- **Phase 2 approved on 27 December 2026.** Controlled ownership is configured on the UAT API for exactly three
  new test workspaces (section 8). The existing workspaces are unaffected; this was verified in Graph after the
  change.
- **No native permission granting** (requirement of 27 December 2026) is specified in section 9. Gaps G1 to G3
  were approved and built the same day: a pilot is secured during provisioning, before it is released.
- **Signed-in UAT validation, 27 December 2026 (section 10).** Tested signed in by the product owner on the three
  pilots, one per template: SharePoint Site, Microsoft Team and External Collaboration. Business Owners cannot add
  users through the native Microsoft 365 interfaces. Sharing links, unique permissions, owner replacement, guest
  access, rollback and Technical Owner security are still to be tested (section 11).
- **Rollout:** a proposal is in `controlled-ownership-rollout-plan.md`. **Nothing beyond the pilots is enabled.**

Follows the feasibility review, `controlled-ownership-feasibility.md`. The Phase 1 approval of 27 December
2026 covered these points:
- a dedicated technical ownership identity;
- owners-only sharing, access requests off, and members unable to create private channels on controlled
  workspaces;
- unique permissions discovered at list, library, folder and item level, and recertified at renewal through
  the Service Desk;
- three new disposable pilot workspaces;
- no change to tenant-wide policies, Production or the existing 24 governed workspaces.

The product owner later clarified private channels. Members are already prevented from creating private
channels by the tenant's Microsoft Teams policy. That policy isn't changed. The Team-level restriction is
added as well, as an extra safeguard on RENORYS-controlled workspaces. Both are validated in the pilot.

---

## 1. What a controlled workspace is

| | Business Owner | Technical ownership identity |
|---|---|---|
| RENORYS | Primary or Secondary Business Owner: approvals, access, renewal, lifecycle | Not a Business Owner; can't be granted or revoked in the access panel |
| SharePoint | **Edit**, through the site's Members group | Site owner (Full Control), through the group's owners |
| Teams and Microsoft 365 group | **Member** | Owner |
| Day-to-day access management | Through RENORYS (Manage Workspace, Find & Request Access, Guest Access) | Nobody signs in as it; RENORYS acts through its own app registration |

Three native settings are also put in place on a controlled workspace:

| Control | Microsoft 365 setting | Effect |
|---|---|---|
| Members' sharing: owners only | SharePoint web `MembersCanShare` = false, and the Members group's `AllowMembersEditMembership` = false (SharePoint's "Only site owners can share files, folders and the site") | Members can't share files, folders or the site, so they can't create unique permissions. Their attempts go to the site owners for approval |
| Access requests off | `SetUseAccessRequestDefaultAndUpdate(false)` and `RequestAccessEmail` = "" | People ask for access through RENORYS. No request is left waiting for the unattended technical owner |
| Members can't create private channels (Teams only) | Team `memberSettings.allowCreatePrivateChannels` = false | A Team-level safeguard on top of the tenant's Teams policy. The tenant policy is not changed |

None of these is a tenant-wide setting. The site's external sharing level (`SharingCapability`, set by
classification) is never changed by them. Neither are existing unique permissions, sharing links, group
membership or guests.

## 2. Off by default: the pilot list scopes everything

**Since 28 December 2026 the scope is configured in Settings › Controlled Ownership** (rollout plan §3, decision D1),
not by the environment list. What is below about the list still describes how matching works; the differences are:
- **Stored** as two JSON records of kind `controlled-ownership`: `config` (mode, templates, divisions, included and
  exempt workspaces, adoption batch size, version and history) and `workspaces` (the ids actually controlled). No
  database migration.
- **Seeded once** from `RENORYS_OWNERSHIP_PILOT_WORKSPACES`: mode *Named workspaces only*, the listed names as
  included workspaces, the three piloted templates, and as controlled the existing workspaces those names match.
  Audited as "seeded the Controlled Ownership configuration". After that the environment list is not read.
- **Explicit list of controlled workspaces.** An existing workspace is controlled only if its id is in that list. It
  gets there when secured at provisioning or reconciled to compliant on Ownership Reconciliation, and leaves only by
  rollback. **Saving the configuration never converts an existing workspace**, and removing a name from the
  included list doesn't release one.
- **Modes:** Off; Named workspaces only (today's pilot behaviour); New workspaces (also every new workspace of an
  enabled template and division); New and adopted (also lets existing ones of an enabled template and division be
  adopted, one previewed reconciliation at a time).
- **Templates** can be switched on only for SharePoint Site, Microsoft Team and External Collaboration, the three
  piloted. Deal sites and DMS need their own pilots (rollout plan D3).
- **Exemptions** need a reason, an approver and a future expiry date, always win, and can't name a workspace that is
  already controlled.
- **Settled at submission.** Whether a new request is controlled is recorded in its plan
  (`secure_controlled_workspace`); the provisioner follows that, so a later configuration change can't alter a
  request already submitted.
- **Ceiling unchanged.** `RENORYS_OWNERSHIP_MODEL` and `RENORYS_TECHNICAL_OWNERS` stay deployment settings; with the
  model `native` nothing is controlled whatever is saved.
- **Who.** Service Administrators only, reading and writing; every save is audited with before, after and reason.
- **If the records can't be read, it fails closed** (changed 28 December 2026, evening; this replaces the earlier
  fallback to the environment list). The API and the lifecycle job load the configuration before serving; until
  it has loaded, and whenever it can't be read:
  - a new workspace request whose ownership depends on it is refused (503 "Controlled Ownership configuration is
    unavailable"), not created native;
  - no existing workspace can be adopted;
  - workspaces known to be controlled stay protected; if even the controlled list is unreadable, every ownership
    decision that depends on it is refused;
  - Settings › Controlled Ownership shows a red banner with the reason, and `/health` reports
    `controlledOwnership: unavailable`. It is audited once when it becomes unavailable, and again when it is
    readable again.
  A refresh failure after a good read keeps the last good configuration for up to ten minutes (`stale`), so a
  brief database blip doesn't stop requests; after that the rules above apply. Only the exception type is shown,
  never connection details.
- **All divisions** (added 28 December 2026, evening). Divisions are either *All divisions*, which includes divisions
  added later, or *Chosen divisions*. Stored as `allDivisions`; a record saved before the flag existed counts as
  all divisions when it names none. Choosing neither is refused.
- **Impact preview before saving** (`POST /governance/controlled-ownership/preview`, Service Administrators). For the
  draft exactly as it stands it reports: existing workspaces converted (always 0); which new workspaces will be
  created controlled; controlled workspaces that stay controlled; existing workspaces that become, or stop being,
  adoptable; how many requests of the last 30 days would have been controlled, before and after; open requests,
  which keep the decision taken at submission; included or exempt names not found. Save carries the preview's
  fingerprint and is refused if the draft changed after it was previewed; the audit entry includes the impact.
- **Workspace picker.** Included and exempt workspaces are chosen from a searchable list of existing workspaces
  (name, template, division; controlled ones can't be exempted). A workspace not requested yet can still be named.
  The exemption approver is chosen from the directory.
- **Information Barriers, creation restrictions and governance approvals** are checked when a request is submitted,
  before the ownership decision, and are not changed by any of this.

The settings are unchanged (`renspace-ownership.md`, Configuration). **What changed on 27 December is that the
business model applies only to workspaces named in `RENORYS_OWNERSHIP_PILOT_WORKSPACES`** (now: in scope of the
saved configuration, as above).

| Setting | UAT (Phase 2 pilot) | Note |
|---|---|---|
| `RENORYS_OWNERSHIP_MODEL` | `business` (set 27 Dec 2026, revision `--0000097`) | |
| `RENORYS_TECHNICAL_OWNERS` | `RenSpace-TechnicalOwner-UAT@CloudAventa.onmicrosoft.com` | |
| `RENORYS_OWNERSHIP_PILOT_WORKSPACES` | `IT-ProjectOrion-INT,IT-ProjectAtlas-CONF,IT-ProjectPhoenix-CONF,IT-ProjectMercury-EXT` (27 Dec, evening) | Never `*`. To be replaced by Service Administration configuration (rollout plan §3) |

**Pilot entries.** An entry names a workspace by its **id**. A new workspace, which has no id until it's
requested, is named by its **requested name, display name or mail nickname**. Matching is exact and ignores
case.

**Workspaces outside the list keep the native model.** This holds even with the model set to `business`:
- They are created with the Business Owners as group owners.
- An approved owner is still added as a native owner.
- Nothing is read or changed in their Microsoft 365 settings.
- The ownership panel says they are outside the pilot.

So the existing 24 governed workspaces can't be affected by the pilot. Before this change, setting the
model to `business` would have applied to every new workspace and every owner change.

`*` still names every workspace. It is not to be used in this phase.

## 3. How a pilot workspace becomes controlled

1. The Business Owner requests the workspace under its pilot name. Provisioning creates the group with the
   technical identity as owner and the Business Owners as members (existing behaviour, now limited to pilots).
2. A Workspaces administrator opens **Administration → Ownership reconciliation → Preview**. It shows:
   - native owners;
   - proposed owners;
   - membership changes;
   - each native control as *In place*, *Not in place*, *Not read* or *Not applicable*;
   - the steps;
   - how each step is undone.
3. **Reconcile** applies the changes in this order, stopping at the first failure:
   1. the technical owner is added and confirmed;
   2. Business Owners are moved from owner to member;
   3. each missing control is set and read back.

   The value of each control before the change is recorded on the run. Every step is audited.
4. **Roll back** restores the controls to their recorded values first, then restores native ownership exactly
   as the run changed it.

A workspace whose ownership is already right but whose controls aren't in place is shown as
*reconciliation required*. Controls that couldn't be read are said to be unread; nothing is claimed about them.

**New pilot workspaces are secured during provisioning (G1, built 27 December 2026; section 9.7).** Every
control is applied and read back before the workspace is released. The preview and Reconcile then confirm that
nothing is missing. For an existing pilot, Reconcile remains the way to apply them.

## 4. Prevented, or only detected

**Prevented** on a controlled workspace, once ownership is reconciled and the controls are in place. "Prevented"
here means for a Business Owner or member. **This is not yet verified live; the pilot tests confirm it.**

| Route | How |
|---|---|
| Add, remove or promote members in Teams, Outlook, My Groups, Entra and SharePoint | Members of a private group can't manage membership |
| Site permissions page, SharePoint groups, direct permissions | Edit has no Manage Permissions |
| Break inheritance, Manage access, Advanced permissions | Edit has no Manage Permissions |
| Share a file, folder or the site with new people (creates unique permissions) | Owners-only sharing |
| "People in your organisation" links | Owners-only sharing, and the site's `DisableCompanyWideSharingLinks` = Disabled (G3, section 9) |
| "Anyone" links and guest sharing | The existing per-classification `SharingCapability` |
| Approve native access requests | Access requests off; Business Owners aren't site owners |
| Invite guests natively | Only group owners can |
| Create shared channels | Only team owners can (Microsoft) |
| Create private channels | Tenant Teams policy (existing) **and** the Team-level setting |

**Detected only.** RENORYS reads and reports these but can't stop them:
- changes by Global, SharePoint or Teams administrators (shown as drift, *reconciliation required*, the next time
  the workspace is read);
- site collection administrators added outside RENORYS (shown to administrators; never changed);
- Full Control held directly by a Business Owner on the site or an item before the move. This is reported in the
  renewal as an exception for the Service Desk and never removed;
- specially approved item permissions made by authorised support, which are allowed by design and recertified at
  renewal;
- **private and shared channel membership, and channel sites.** These are not read today (section 6).

## 5. Unique permissions: discovered, recertified, never removed

**Discovery.** The permission scan covers every list the site shows (`Hidden eq false`):
- document libraries, Site Pages included;
- lists that aren't libraries, a change from 27 December 2026;
- their folders, files and list items.

A list item is named by its title and id. In Manage Workspace → Unique permissions, lists and list items have
their own filters and icons. Detail is still capped at 500 items per scan (`permission_scan_max_detailed`); the
count is always exact.

**Freshness.** Opening a renewal checks the age of the last completed scan:
- older than **24 hours**, or no scan at all: a scan starts in the background. The page isn't held up. It shows
  the last results with their date, says "A fresh scan is running", and offers *Check again*;
- 24 hours old or newer: it isn't repeated.

**Recertification in the renewal** (both themes, the same component):
- Every unique item is listed, up to 200 per renewal. Each row shows its kind, path and link, who has what, and how
  it differs from what it would inherit.
- The Business Owner marks each one **Still appropriate** or **Needs remediation**. *Mark the rest as still
  appropriate* fills the remaining rows. A renewal can't be completed until every listed item has a decision.
- For *Needs remediation*, the organisation's **existing Service Desk instructions** are shown (Settings →
  Workspace locking). The owner can add what needs to change and a ticket reference.
- The decisions, and the date of the scan they were made against, are recorded on the renewal. The renewal's audit
  entry gives the counts, and each remediation item gets its own audit entry, which says the permission was left
  in place.
- Items beyond 200 are named by count and acknowledged by completing the renewal.
- **Nothing is removed. Inheritance is never restored, and the renewal is never blocked by a remediation
  decision.**

**Wording.** Where the access review used to say "Remove them in SharePoint…", it now says: raise a Service Desk
request for authorised SharePoint support, as described in the organisation's Service Desk instructions; RENORYS
doesn't remove permissions or restore inheritance automatically. This applies to unique permissions, site-group
grants, guests holding SharePoint permissions, and standalone sites.

## 6. Microsoft Graph permissions to discover channels (not requested)

Source: Microsoft Learn API reference pages, read 27 December 2026. **No consent was requested or granted.**

| What | Least-privileged application permission | Notes |
|---|---|---|
| List a team's channels, including private ones | `ChannelSettings.Read.Group` (resource-specific consent) | `Channel.ReadBasic.All` or `ChannelSettings.Read.All` tenant-wide. `Group.Read.All` / `Group.ReadWrite.All` (already held) are accepted "only for backward compatibility" |
| List all channels including shared channels shared into the team (`allChannels`, `incomingChannels`) | **`Channel.ReadBasic.All`** | Not accepted under `Group.*` |
| Members and owners of a channel (`members`, `allMembers`) | `ChannelMember.Read.Group` (RSC) | **`ChannelMember.Read.All`** tenant-wide |
| Teams a shared channel is shared with (`sharedWithTeams`) | `ChannelMember.Read.Group` (RSC) | **`ChannelMember.Read.All`** tenant-wide |
| A channel's SharePoint folder (`filesFolder`) | `Files.Read.All` | `Sites.Read.All` and higher. The held `Sites.FullControl.All` is expected to cover it (**verify**) |
| Read or change the Team's member settings (`GET`/`PATCH /teams/{id}`) | `TeamSettings.Read.Group` / `TeamSettings.ReadWrite.Group` (RSC) | **Used by Phase 1 under the held `Group.ReadWrite.All`**, which Microsoft lists "only for backward compatibility" |

**What the user would be asked to consent to:** `Channel.ReadBasic.All` and `ChannelMember.Read.All`, both
application permissions needing admin consent.

**Security implications:**
- Both are **read-only and tenant-wide**. RENORYS could read channel names, descriptions and membership in every
  Team in the tenant, not only governed ones. RENORYS would read only governed workspaces, but the permission
  doesn't restrict it.
- Neither gives access to messages or files.
- Managing channel membership would need `ChannelMember.ReadWrite.All`, a write permission that can also change
  owners. It is **not proposed**.
- The narrower alternative is resource-specific consent (`*.Group`), granted per Team when the RENORYS app is
  installed in it. That needs a Teams app package and per-Team installation, a larger change.

Until consent is approved, channels stay a stated limitation: "detected only" isn't possible either; they are
**not read**.

## 7. The technical ownership identity (created 27 December 2026)

> **Mandatory security requirement:** `docs/design/technical-owner-identity.md` (TO1–TO8). The identity is strictly
> non-interactive: nobody signs in as it, and RENORYS never authenticates as it. It is blocked by a dedicated
> Conditional Access policy before it is enabled, every sign-in attempt raises an alert, and it holds no roles
> and no credentials. Break-glass accounts stay separate. One identity supports at most 1,000 controlled Teams.

| | |
|---|---|
| Account | `RenSpace-TechnicalOwner-UAT@CloudAventa.onmicrosoft.com`, display name "RenSpace Technical Owner (UAT)", object ID `bc8f6a21-a55f-490e-bfbf-e9661b7dc139` |
| Type | Cloud-only **member** account (not synchronised, not a guest) |
| Sign-in | Account **enabled** (27 Dec) because Microsoft Teams requires an enabled owner, and **blocked by a dedicated Conditional Access policy** ("RENORYS – Block Technical Owner (UAT)", all resources). Every sign-in attempt raises an alert. Nobody signs in as it; RENORYS never does. See `technical-owner-identity.md` §7 |
| Password | Random, generated in memory at creation, never displayed, stored or written anywhere. Nobody knows it |
| Licences | None |
| Directory roles, groups | None (Graph `memberOf` is empty) |
| Azure roles | None |
| RENORYS configuration | Named in `RENORYS_TECHNICAL_OWNERS` on the UAT API (Phase 2, 27 Dec 2026) |

**To verify in the pilot:**
- that Teams shows a Team correctly when its only owner is unlicensed and blocked from sign-in;
- where join requests go.

If a blocked owner causes a problem, the remedy is to enable sign-in on the account and restrict it through
Conditional Access instead. That needs a separate approval.

**Outcome, 27 Dec 2026.** It did cause a problem: IT-ProjectPhoenix-CONF failed, because Microsoft Teams requires
an enabled owner. The user approved preparing a dedicated blocking policy, validated in Report-only and What If.
The account stays disabled until the policy is On and its scope is verified. Runbook:
`technical-owner-identity.md` §5.

## 8. Pilot (Phase 2, approved 27 December 2026)

The word "Copilot" and look-alikes are avoided, so the pilot isn't confused with Microsoft Copilot. The pilot
workspaces are three new test workspaces, and controlled ownership is configured **exclusively** for them:

| Workspace (display name, as the pilot list names it) | Template | Request it as (division IT) |
|---|---|---|
| `IT-ProjectOrion-INT` | SharePoint Site | Name "Project Orion", Internal |
| `IT-ProjectAtlas-CONF` | Microsoft Team | Name "Project Atlas", Confidential. **Superseded** by Phoenix: the name can no longer be requested (rule NR1) |
| `IT-ProjectHorizon-EXT` | External Collaboration | Name "Project Horizon", External Limited. **Superseded** by Mercury; never created |
| `IT-ProjectPhoenix-CONF` | Microsoft Team | Name "Project Phoenix", Confidential. Created 27 Dec |
| `IT-ProjectMercury-EXT` | External Collaboration | Name "Project Mercury", External Limited. Created 27 Dec |

The naming policy gives exactly these names (checked against `derive_identity`). Pilot matching is exact, so the
older workspaces GA-ProjectOrion-SCONF, GA-ProjectAtlas-CONF and GA-ProjectHorizon-CONF (the last still active) are
**not** matched; a test pins this. Before the change, no UAT workspace or Microsoft 365 group had any of the three
names.

**How each one runs:**
1. A Business Owner requests it with its name as above; it is approved and provisioned. The group is created with
   the technical identity as its only owner, and the two Business Owners as members. RENORYS records them as
   Primary and Secondary Business Owners.
2. A Workspaces administrator opens Administration → Ownership reconciliation → the workspace → **Preview**. It
   should show:
   - ownership already as the model requires;
   - native controls **Not in place**;
   - steps that set each control;
   - "Restore the previous value" rollback lines.
3. **Only after the preview has been reviewed**, Reconcile. Then confirm the controls read **In place**.
4. Roll back stays available on the run: it restores the recorded values, then native ownership.

**Not authorised and not done:**
- additional Graph permissions (channels stay unread);
- any change to the existing 24 workspaces, tenant-wide policies or Production.

**Accounts:** ordinary licensed users with no Entra, SharePoint or Teams administrator role. There are two
Business Owners (A and B), a member, an outsider, an existing guest for EXT, and a BAU SharePoint administrator
for the unique-permission test only. The tests are T1 to T18 in `controlled-ownership-feasibility.md` §11, plus:
- **T8a:** as Owner A and as a member, try to create a private channel in `IT-ProjectAtlas-CONF`. The Team-level setting
  blocks it. Record the tenant policy as it shows in the Teams client, without changing it.
- **T8b:** temporarily leave the Team-level setting in place, and confirm the tenant policy alone already blocks
  it, by reading the policy assigned to the test accounts (read only).

**Exit:**
- T1 to T16 pass in both themes, with screenshots and Graph or SharePoint reads before and after.
- Only then can any existing workspace be considered, one at a time, with separate approval.

## 9. No native permission granting (requirement added 27 December 2026)

**Status:**
- G1, G2 and G3 were approved and built on 27 December 2026, for the three pilot workspaces only (section 9.7).
- Automated tests pass locally. Deployed to UAT.
- **Not yet validated signed in.** Rows NPG1 to NPG16 are to be run on each pilot.

### 9.1 The requirement

On a controlled workspace, **no ordinary user can grant new access through SharePoint, Teams or Microsoft 365
itself.** This includes the Primary and Secondary Business Owners. Users can still collaborate and send links to
documents. A link reaches only people who already have access; it creates no new access right.

| # | Requirement |
|---|---|
| R1 | The site's default sharing link is **People with existing access**, where Microsoft supports this per site |
| R2 | "People in your organisation" links, "Anyone" links and every other link that grants access are prevented |
| R3 | Business Owners and members can't change membership directly or create unique permissions |
| R4 | Native access requests are off |
| R5 | All routine grants go through RENORYS, including external guests on EXT workspaces |
| R6 | Existing unique permissions, and changes specially authorised through the Service Desk, are kept. They are shown at renewal and recertified |
| R7 | All mandatory controls are applied **automatically during provisioning**, before the workspace is released to its users |
| R8 | Microsoft 365 limitations and privileged administrator exceptions are documented (9.4) |
| R9 | Enforcement is verified by attempting each action, not by whether a button shows (9.5) |

**A link and an access grant are different things.** A "People with existing access" link changes no
permission: it is just the address of the item. "Specific people", organisation and "Anyone" links, and "Add
people", do change permissions on the item. They create a sharing link, which makes the item uniquely
permissioned, or a direct grant. So R2 and R3 are met by stopping those, while copying an existing-access link
stays open to everyone.

### 9.2 How each requirement is met

| Req | Control | Status today |
|---|---|---|
| R1 | Site property `DefaultLinkToExistingAccess` = true (Microsoft: "the default sharing link will be a People with Existing Access link (which does not modify permissions)") | **Built (G2)**: set at provisioning and by Reconcile, read back, restored by Roll back |
| R2, organisation links | Owners-only sharing, and the site property `DisableCompanyWideSharingLinks` = Disabled ("Disables People in your organization links") | **Built (G3)**: as R1 |
| R2, "Anyone" links | The site's external sharing level, `SharingCapability`, set by classification. None of 0, 1 or 3 allows Anyone links | Unchanged, and now **checked**: a pilot whose level allows Anyone links (2) is not released. RENORYS never changes the level here |
| R2, "Specific people" links and Add people | Owners-only sharing (`MembersCanShare` = false; Members group `AllowMembersEditMembership` = false) | **Built**, applied at reconcile. Whether it also blocks Specific people links to people who already have access is **not documented by Microsoft: verify (G5)** |
| R3, membership | Business Owners are **members**, not owners, of the private group and the Team | **Built** (provisioning creates the technical identity as sole owner) |
| R3, unique permissions | Edit has no Manage Permissions; owners-only sharing | **Built** |
| R4 | `SetUseAccessRequestDefaultAndUpdate(false)`, `RequestAccessEmail` = "" | **Built**, applied at provisioning and by Reconcile |
| R5 | RENORYS acts app-only through its own registration (existing `Group.ReadWrite.All`, `Sites.FullControl.All`) | **In place**. EXT guests are granted through Guest Access as today |
| R6 | Discovery at list, library, folder and item level; item-by-item recertification at renewal; Service Desk wording | **Built** (section 5) |
| R7 | A provisioning step for controlled workspaces that applies every control and reads it back, before status Active and before the owner notice | **Built (G1)**, section 9.7 |
| R8 | This section (9.4) | Documented |
| R9 | Register rows NPG1 to NPG16, run on each of the three pilots | Specified, **not run** |
| "Including when the recipient already has access" (27 Dec approval) | Owners-only sharing is the only per-site control. Microsoft offers no setting that stops a "Specific people" link to someone who already has access while still allowing existing-access links | **Microsoft limitation, reported for review** (9.4). Verified by NPG7; if allowed, detected by the scan and recertified at renewal |

None of these is a tenant-wide setting. Each is a property of one site, one group or one Team.

### 9.3 Gap assessment

| # | Gap | Proposed fix | Permission or tenant change needed? |
|---|---|---|---|
| G1 | **Built 27 Dec.** Controls were not applied at provisioning (R7). A pilot created today is released with Microsoft's defaults: members can share, and access requests are on, until an administrator reconciles | Add a step "Applying controlled ownership settings" to every template, for workspaces the pilot list names only. It goes after `assign_owners` and before `schedule_certification`, so it runs before release. It applies each control, reads it back, and records the previous values as reconcile does, so rollback still works. If a control can't be confirmed, the request fails visibly and is not released. Workspaces outside the pilot are untouched | No. Uses the same calls reconcile already makes |
| G2 | **Built 27 Dec.** `DefaultLinkToExistingAccess` was not set (R1) | Set it through the SharePoint admin route RENORYS already uses for `SharingCapability` (`PATCH SPO.Tenant/sites('<id>')`, read back with `GetSitePropertiesByUrl`). Show it as a fourth native control, with its previous value recorded and restored on rollback | No new permission expected. Microsoft documents the property for `Set-SPOSite` but not for this REST route, so **writing it app-only must be proved on one pilot first** |
| G3 | **Built 27 Dec.** `DisableCompanyWideSharingLinks` was not set (R2) | Same route and pattern as G2, as a fifth native control | Same as G2 |
| G4 | None: "Anyone" links | Already prevented by classification. EXT with named partner domains uses level 1 (new guests allowed), but only site owners, that is the technical identity, can share | None |
| G5 | Not known whether owners-only sharing stops a member creating a "Specific people" link to someone who **already** has access. Such a link creates a sharing link and unique permissions, though no new person gains access | Verify in the pilot (NPG7). If it is allowed, the result is detected by the scan and shown at renewal (R6). No further control exists per site | None |
| G6 | None: access requests | Built | None |
| G7 | None: membership | Built | None |
| G8 | None: unique permission visibility | Built | None |
| G9 | Privileged roles can always grant (9.4) | Documented; changes are detected, not prevented | None |
| G10 | No automated probe proves enforcement | The register tests attempt each action directly and then read the result (9.5). An automated probe would need sign-in as an ordinary user, so it is not proposed | None |
| G11 | Files shared from OneDrive, Teams chats, meeting recordings and Loop are outside the workspace's site | Out of scope: governed by the tenant's OneDrive and Teams policies, which are not changed | Would need a tenant change: not proposed |
| G12 | Private and shared channels: their sites and membership are not read | As section 6: needs a Graph permission that is not authorised. Private channel **creation** by members is blocked (tenant policy and Team setting); shared channels can be created only by team owners | Yes, if ever wanted: not requested |

**What the default link does and doesn't do (G2).** Microsoft: the default sets "the default type of link …
while still allowing users to select other types of links as needed." So the default is a convenience, not a
control. What actually stops access being granted is owners-only sharing, the company-wide link setting (G3) and
the classification's external sharing level.

**Recommended order:** build G1 to G3, and test them, **before** the three pilots are requested. The provisioning
step (CTL5, NPG1) is then tested on the pilots themselves, and Reconcile on a pilot becomes a check that nothing
is missing.

### 9.4 Microsoft 365 limitations and privileged exceptions

**People who can always change access, whatever these settings say:**
- Global Administrators and SharePoint Administrators. Microsoft: they "don't have automatic access to all sites …
  but they can give themselves access to any site".
- Teams Administrators and Groups Administrators: membership and ownership of any group or Team.
- Site collection administrators.
- The technical ownership identity (site owner and group owner). Nobody signs in as it: its sign-in is blocked.
- RENORYS itself, app-only, which is how routine grants are made (R5).
- Authorised Service Desk support, for specially approved item permissions (R6).

Their changes are **detected, not prevented**:
- ownership and control drift shows as *reconciliation required* when the workspace is next read;
- unique permissions appear in the scan and at renewal.

**Limitations:**
- The default link type (R1) is a default, not a restriction (above).
- `DefaultLinkToExistingAccess` and `DisableCompanyWideSharingLinks` are documented for `Set-SPOSite`. Their use
  through the REST admin route, app-only, must be proved (G2, G3).
- **For review: unique permissions when the recipient already has access.** Owners-only sharing is a site
  setting. Microsoft doesn't document its effect on a member's "Specific people" link to someone who already has
  access, and there is no other per-site setting to stop it. If SharePoint allows it, nobody new gains access,
  but the item gets a sharing link and so unique permissions. The only remaining routes would be tenant-wide
  settings (not authorised) or removing links afterwards (not authorised: nothing is removed). RENORYS then
  detects it in the scan and it is recertified at renewal. NPG7 establishes which applies (G5).
- Anyone with access to a file can still copy its content or download it and send the copy. Preventing that is a
  sensitivity label and data loss prevention matter, already covered by classification, not a permission control.
- OneDrive, Teams chat files, meeting recordings and Loop components are outside the workspace (G11).
- Channel sites and channel membership are not read (G12).
- Changes made by Microsoft 365 administrators appear only on the next read; there is no real-time alert.

### 9.5 Verifying enforcement, not buttons

A hidden or greyed button proves nothing: the same action may be reachable another way. Each scenario is
therefore run in three ways, as Owner A and as a member, on each pilot:
1. **Through the interface:** SharePoint, Teams, Outlook, My Groups and the Entra My Account portal.
2. **Directly**, as the same user:
   - a known address such as `/_layouts/15/user.aspx` (site permissions) or `/_layouts/15/people.aspx`;
   - the SharePoint REST API from the browser's developer console, signed in as that user, with the page's
     request digest. Examples: `ShareLink` with `linkKind` 2 or 3 (organisation) and 4 or 5 (anyone);
     `breakroleinheritance`; `roleassignments/addroleassignment`; adding a user to the site's Members group.
   - Graph Explorer **only if it is already consented** for the test user. No consent is given for this.
3. **Afterwards, read what changed.** Run a RENORYS unique-permissions scan, and read the group's owners and
   members in Graph. Compare with a baseline taken before the scenario. A pass means **nothing changed**, whatever
   the interface showed.

The register (`UAT-OUTSTANDING-TEST-REGISTER.md`, rows NPG1 to NPG16) has a result column for each pilot.

### 9.6 Approval

G1, G2 and G3 were approved on 27 December 2026, for IT-ProjectOrion-INT, IT-ProjectAtlas-CONF and
IT-ProjectHorizon-EXT only. No change to the existing 24 workspaces, tenant-wide policies, Graph consent or
Production was authorised, and none was made.

### 9.7 How provisioning secures a pilot (G1 to G3, built)

**Only for a new workspace the pilot list names.** For it, the plan gets one more step, *Applying and confirming
controlled ownership settings before release*, just before the last step (scheduling the first certification).
Any other workspace's plan and provisioning are unchanged.

1. **The group is created with the technical identity as its only owner and no members.** The Business Owners
   are *not* added at creation any more, so until step 4 nobody but the technical owner can reach the workspace.
   The classification's sharing level is set by the existing steps, as before.
2. **Every control is read.** If anything can't be read, provisioning stops: nothing is claimed. A new Team that
   Graph doesn't yet report is read again for up to a minute, and never treated as "no Team".
3. **Each missing control is applied and read back:**
   - members' sharing: owners only;
   - access requests off;
   - default link: People with existing access;
   - "People in your organisation" links off;
   - a Team's private channels: members can't create them.

   "Anyone" links are checked only. The values before are recorded as a reconciliation run.
4. **Read again.** Only when every control is confirmed are the Business Owners added as Microsoft 365 members
   (Edit, no Full Control). Then:
   - **Membership is verified with a bounded retry.** Graph shows newly added members only after a few seconds.
     The first IT-ProjectOrion-INT run failed because the membership was read once, 0.7 s after the additions
     had succeeded. The members are now read again after 3, 5, 7, 10, 15, 20 and 30 seconds: 90 seconds in all.
     Nothing is added a second time. If a Business Owner is still missing after 90 seconds, the step fails with a
     message saying so. The failure is audited as "not released" and can be retried.
   - **The owners are read** after membership is confirmed. The technical identity must still be the only native
     owner, or the step fails and the workspace is not released.
5. Then the workspace is registered, put in the inventory, published as Completed, and the completion notices are
   sent. All of this was existing behaviour.

**If any control isn't confirmed, the request fails and the workspace is not released:**
- no workspace record or inventory entry;
- no completion notice; the requester gets the existing failure notice;
- the Business Owners are not in the group.

Each step is audited, including "not released". **Retry** resumes at the securing step, and the values first
recorded are kept. It doesn't create duplicates:
- earlier steps aren't run again, so no second site or group;
- controls already in place aren't re-applied;
- an existing member's "already exists" reply counts as added, so no second membership;
- the completion notice is sent once, when the request finally completes. Retry itself sends no notice. A site whose sharing level allows Anyone links fails without retry, because RENORYS doesn't
change the classification's level.

**Rollback and reconciliation.** The run is attached to the workspace when it is registered. The ownership panel
lists it, and **Roll back** restores each control to its recorded value. Nobody's ownership is changed, because
provisioning made nobody an owner except the technical identity. Preview and Reconcile work as before; on a
newly secured pilot they should find nothing to do.

**Existing authorised permissions only.** Each call and the permission it relies on:

| Call | Permission | Status |
|---|---|---|
| Group creation, member add, Team settings | `Group.ReadWrite.All` (Graph, app-only) | Already used in UAT |
| Site web settings, Members group, access requests | SharePoint `Sites.FullControl.All` (certificate) | Already used in UAT |
| `GetSitePropertiesByUrl` and `PATCH SPO.Tenant/sites('<id>')` | The same SharePoint permission | Already used in UAT for `SharingCapability` and sensitivity labels |

Microsoft documents `DefaultLinkToExistingAccess` and `DisableCompanyWideSharingLinks` for `Set-SPOSite`, not
for this REST route. Whether the route accepts them app-only is therefore **proved by the first pilot**: if
SharePoint refuses them, or doesn't report them when read back, that pilot is not released and the failure says
which setting it was. No new consent is requested either way.

## 10. Signed-in UAT results (27 December 2026)

| Pilot | Template | Provisioning | Signed in (product owner) | Read-back |
|---|---|---|---|---|
| IT-ProjectOrion-INT | SharePoint Site | Completed; 4 controls confirmed before release | Business Owners cannot add users natively | Graph: Technical Owner the only owner; 2 Business Owners as members |
| IT-ProjectPhoenix-CONF | Microsoft Team | Completed on retry after the Technical Owner was enabled; 5 controls confirmed; members confirmed after 3 s | As above | As above |
| IT-ProjectMercury-EXT | External Collaboration (External Limited) | Completed; 4 controls confirmed; members confirmed after 8 s | As above | As above; no guests |

The Technical Owner made no sign-ins during any provisioning. Register rows passed: CTL5, NPG1 (step),
NPG9 (interface, Business Owner), TOI7 and TOI8.

This confirms requirement R3 (membership) through the interface on all three templates. It does not yet cover
the member role or the direct REST routes (section 9.5).

## 11. Remaining scenarios

These are listed in `controlled-ownership-rollout-plan.md` §2 and in the register:
- **sharing links:** NPG2–NPG7, NPG11, including G5;
- **unique permissions:** NPG8, NPG14, CTL2, CTL3, CTL9, UP-E1–E9;
- **owner replacement:** CTL11–CTL13;
- **guest access:** NPG10, NPG13, CTL8, CTL14;
- **Technical Owner security:** TOI1, TOI5, TOI6, the P1 licence;
- **Teams owner-only features:** NPG12, CTL16;
- **drift and rollback:** NPG15, NPG16, CTL6, CTL10;
- **lifecycle:** CTL17.

The deal sites and the DMS workspace need their own pilots before they are included.

## 12. Code

| Part | Where |
|---|---|
| Pilot scoping | `domain/ownership.py` (`applies_to`, `for_workspace`, `outside_pilot`); `api/deps.py` (`_scoped`, `_new_workspace_scope`); `providers/workspace_access.py` (`owner_is_native`); `providers/graph.py` and `providers/mock.py` (`_business_owned`) |
| Native controls | `domain/native_controls.py` (the rule); `providers/native_controls.py` (SharePoint REST, tenant admin API and Graph; in-memory stand-in); `services/ownership_service.py` (read, preview, reconcile, rollback) |
| Securing at provisioning (G1) | `services/ownership_service.py` (`secure_new_workspace`, `link_provisioning_run`); `services/workspace_service.py` (`_plan_securing`); `services/runner.py` (step handlers); `providers/graph.py` (`add_business_members`; Business Owners not added at creation for pilots) |
| List scanning | `providers/sharepoint_permissions.py`; `domain/permission_scan.py` (`ScopeKind.LIST`, `ITEM`) |
| Renewal recertification | `services/permission_recertification_service.py`; `services/workspace_renewal_service.py`; `components/shared/lifecycle/workspace-renewal-page.tsx` |
| Wording | `services/review_scope_service.py` (`SERVICE_DESK`) |
| Configuration (D1) | `domain/ownership.py` (`ControlledConfig`, `controls_new`, `adoptable`, `may_reconcile_ws`); `services/controlled_ownership_service.py` (seed, load, view, validate, save, mark and unmark); `api/routes/governance.py` (`GET`/`PUT /governance/controlled-ownership`); `main.py` (load and 60 s refresh); `components/shared/governance/controlled-ownership-section.tsx` |
| Tests | `tests/test_controlled_ownership_config.py`, `e2e/tests/settings-redesign.spec.ts`, `tests/test_controlled_provisioning.py`, `tests/test_ownership.py` (`PilotScopeTests`, `NativeControlsTests`), `tests/test_permissions.py`, `tests/test_review_scope.py`, `tests/test_permission_recertification.py`, `e2e/tests/renewal-unique-permissions.spec.ts` |
