# Outstanding signed-in UAT test register

CloudAventa UAT only. This lists every delivered change that has passed automated local tests but
has **not** yet been validated by the product owner signed in to UAT. A row moves to *Passed* only
after a signed-in run. Automated local results alone never make a feature ready.

- **Environment:** UAT web `ca-renorys-uat-web`, API `ca-renorys-uat-api`, job
  `caj-renorys-uat-lifecycle` (resource group `rg-polaris-api`).
- **Baseline:** tag `uat-baseline-2026-12-26`. The UAT image is built from commit `248e43e`; API
  revision `--0000087`, web `--0000081`.
- **Status values:** Not run · Passed · Failed (with a note) · Blocked (with the reason).
- **Related registers:** session checks S1–S9 are in `DEMONSTRATION-ACCEPTANCE-CHECKLIST.md`.
  Report checks are in `reports/governance-reports-acceptance-tests.md`.

_Last updated 28 December 2026 (Settings redesign and Controlled Ownership configuration added: SET1–SET10; impact preview, picker, All divisions, fail-closed and UAT enablement: SET11–SET16)._

## Guest access and Find & Request Access

| # | Feature | Do (signed in) | Expect | Status |
|---|---|---|---|---|
| G1 | Owner adds a guest without approval | As a Business Owner of FA-ProjectBlackstoneRidgeEXT-EXT: Manage Workspaces → the workspace → Guest access → **Add guest**. Pick Dhanush Priyan, set 30 days and a reason, then press **Add guest** | The dialog says no approval is needed. The guest is a member at once; the guest list shows Completed with you as sponsor; an audit entry reads "added guest access (Business Owner)" | Not run |
| G2 | Guest lookup with `#EXT#` | Part of G1 | No "No person … in the directory" error | Not run |
| G3 | Guest domains: tenant policies | Settings → Workspace requests → Guest access domains | Shows *Use Microsoft 365 tenant policies*. The EXT workspace's Guest access card says guest domains are decided by Microsoft 365 tenant policies | Not run |
| G4 | Guest domains: switch and restore | As a Service Administrator, switch to *Restrict to approved domains* and reload; then switch back | The choice is kept after reload. Both changes appear in the audit. A non-administrator can't change it | Not run |
| G5 | Guest rules still enforced | Try Add guest on a non-EXT workspace and on a Strictly Confidential workspace | No Add guest button, and the reason is shown. Sharing settings unchanged | Not run |
| G6 | Guest end date | After G1, check the guest's end date | Removed at the end date by the lifecycle job (check later, or with a 1-day grant) | Not run |
| G7 | Add control: internal only | On any workspace, use "Add internal users and groups" and search for a guest | No guests are offered; internal people and groups are | Not run |
| F1 | Request for another internal user | Find & Request Access → a site → Requested for: Another internal user → pick a colleague → submit | Goes to the site owners' approval. Approvals show "for <name>" and "Requested by". On approval the colleague gets the access and is notified | Not run |
| F2 | Recipient without a RENORYS licence | As F1, for an unlicensed colleague | Allowed. The completion notice says workspace access doesn't need a RENORYS licence. No licence is assigned (check Licensing) | Not run |
| F3 | Unlicensed requester | Sign in as an unlicensed user and try to request | Refused | Not run |
| F4 | Request for an existing guest | Find & Request Access → an EXT site → Requested for: Existing guest user → pick a guest → choose a duration → submit | The picker offers guests only. The request goes to approval; access is given to the guest with an end date | Not run |
| F5 | Guest option off non-EXT | Find & Request Access → a non-EXT site | No guest option offered | Not run |

## Locking, remediation, Service Desk, classification

| # | Feature | Do (signed in) | Expect | Status |
|---|---|---|---|---|
| L1 | Real lock via Demo Controls | Settings → Certification Demo Controls: pick a UAT-created workspace, choose *Overdue* with "Lock in SharePoint (NoAccess)", run and confirm | The site is locked in SharePoint (NoAccess), the lock email is received, and the live state reads Locked | Not run |
| L2 | Unlock on renewal | Complete the workspace's renewal (Certifications → Review & Renew, during a temporary unlock) | The renewal lock is released; the site is unlocked in SharePoint | Not run |
| L3 | Service Administrator unlock | Workspace oversight → Unlock with a ticket reference and justification | A temporary unlock (3 days); audited; email received | Not run |
| L4 | Business Owner refused unlock | As a Business Owner, try to unlock | Refused, and the Service Desk instructions are shown | Not run |
| L5 | Temporary unlock re-lock | After L3, let the unlock expire (or set a short period) | Locked again by the lifecycle job; re-lock email received | Not run |
| L6 | Owner remediation | Make a Business Owner invalid (test account), then wait for the lifecycle pass | POL-003 raised, a 7-day remediation opens, and the reminder and expiry notices arrive | Not run |
| L7 | Restore | Demo Controls → Restore | Dates restored and any demonstration lock released | Not run |
| C1 | Classification change | Manage workspace → Change classification… on a UAT-created workspace → approve | Label and name suffix applied and read back. **Sharing unchanged.** Certification date recalculated; Business Owners emailed | Not run |
| C2 | EXT not reclassifiable | Open Change classification on an EXT workspace | Not offered | Not run |
| J1 | Lifecycle job run audit | Settings → Workspace locking → runs | Runs every 30 minutes, with no overlapping or duplicate runs and no duplicate emails | Not run |
| E1 | Email layout | Open any new lifecycle email received above | Customer logo and footer, "Create. Govern. Protect.", "Sent by RENORYS \| Powered by REN-IT" | Not run |

## Information barriers, creation restrictions, initial approval (26 Dec, branch `feature/information-barriers`)

The test identities exist in CloudAventa (see `docs/design/renorys-test-identities.md`): users
ib.ga.banker, ib.ga.banker.nested, ib.rbn, ib.fa, ib.fa.rbn, ib.wm and ib.wm.approver, and groups
GA-Bankers (holding GA-Bankers-Desk), RBN, FA, WM-Approvers, Mixed-Direct, Mixed-Nested and
FA-RBN-Compatible. All three configurations are saved in UAT (26 Dec, actor `uat-configuration`): the barriers, RENORYS-TEST-IB-GA-Bankers → no External Collaboration, and division WM → initial approval by RENORYS-TEST-IA-WM-Approvers.

| # | Feature | Do (signed in) | Expect | Status |
|---|---|---|---|---|
| IB1 | Configured barriers | As a Service Administrator: Settings → Information barriers | Segments GA Bankers (GA), FA (FA), RBN (RBN); barriers GA Bankers ↔ FA and GA Bankers ↔ RBN. Audit shows "changed the information barriers" by `uat-configuration` | Not run |
| IB0a | Panel layout | Settings → Information barriers, Modern and Classic | Sections in order: Information Barrier Segments, Information Barrier Rules, Effective Information Barrier Matrix. Segment columns Segment Name, Entra Security Group, Associated Divisions, aligned. Divisions shown as blue badges and changed from a multi-select dropdown. The saved GA/FA/RBN mapping appears unchanged | Not run |
| IB0 | Barrier matrix | Same panel, both themes | GA Bankers: GA Allowed, FA Blocked, RBN Blocked, Other Allowed. FA and RBN: GA Blocked, rest Allowed. Other users: all Allowed. Green and red badges and the note shown. Change and save a barrier: the matrix updates | Not run |
| IB7 | RBN division | Create workspace: choose division RBN | RBN is offered; the name starts `RBN-` | Not run |
| IB8 | Direct mixed group | Add RENORYS-TEST-IB-Mixed-Direct to a GA workspace, then to an FA workspace | Both refused (it holds ib.fa and ib.ga.banker) | Not run |
| IB9 | Nested mixed group | Add RENORYS-TEST-IB-Mixed-Nested to an FA workspace, then to a GA workspace | FA refused (ib.ga.banker.nested through GA-Bankers-Desk); GA allowed | Not run |
| IB10 | Compatible group | Add RENORYS-TEST-IB-FA-RBN-Compatible to an FA workspace, then to a GA workspace | FA allowed; GA refused | Not run |
| IB2 | Person blocked | Add ib.rbn to a GA workspace (Add internal users and groups) | Refused with "Information barrier…"; audited | Not run |
| IB3 | Compatible | Add ib.rbn and ib.fa.rbn to an FA workspace | Allowed (normal process) | Not run |
| IB4 | Nested person | Add ib.ga.banker.nested to an FA workspace | Refused (GA Bankers through GA-Bankers-Desk) | Not run |
| IB5 | Access request | As ib.rbn, request access to a GA site (Find & Request Access) | Refused when raised | Not run |
| IB6 | Business Owner | Nominate ib.ga.banker as Business Owner of an FA workspace (ownership change or new workspace) | Refused | Not run |
| IB11 | Re-check before granting | As ib.wm, request Member access to an FA site (allowed). Before approving, add ib.wm to RENORYS-TEST-IB-GA-Bankers; then the Business Owner approves | Provisioning fails with "Information barrier…"; no access added; audited. Remove ib.wm from the group afterwards | Not run |
| IB12 | No cache (group) | Add RENORYS-TEST-IB-FA-RBN-Compatible to an FA workspace and remove it again (allowed). Then add ib.ga.banker to RENORYS-TEST-IB-FA-RBN-Compatible in Entra and, straight away, add the group to the FA workspace again | Refused at once, naming GA Bankers (no 10-minute wait). Remove ib.ga.banker from the group afterwards | Not run |
| IB13 | No cache (template) | As IB12, with an External Collaboration workspace of any division and a group just given a GA Bankers member | Refused at once by the workspace template restriction | Not run |
| IB14 | Unverifiable | Not runnable on demand in UAT (needs Graph to fail or throttle persistently); covered by automated tests | The change is refused, never allowed | Automated only |
| CR2 | Access restriction (settings) | Settings → Workspace creation and access restrictions | RENORYS-TEST-IB-GA-Bankers: Can't create External Collaboration; Can't access External Collaboration (blue badges, aligned columns) | Not run |
| CR3 | Both restrictions named | As a Business Owner of RBN-SIVAMANBE-EXT, add ib.ga.banker | Refused. The message names both: Information Barrier (GA Bankers ↔ RBN) and Workspace template restriction (External Collaboration). Laid out with User, Workspace and the list. Audited as "information barrier and a workspace template restriction" | Not run |
| CR4 | Template only | Add ib.ga.banker to FIN-HisWays-EXT (FIN, no barrier) | Refused: Workspace template restriction only | Not run |
| CR5 | Nested and group | Add RENORYS-TEST-IB-Mixed-Nested to FIN-HisWays-EXT; add RENORYS-TEST-IB-GA-Bankers itself | Both refused (ib.ga.banker.nested through GA-Bankers-Desk; the restricted group itself) | Not run |
| CR6 | Access request | As ib.ga.banker.nested, request access to FIN-HisWays-EXT (Find & Request Access) | Refused when raised, naming the template restriction | Not run |
| CR7 | Owner nomination | Nominate ib.ga.banker as Business Owner of FA-ProjectBlackstoneRidgeEXT-EXT; and as a nominated owner of a new FA External Collaboration request | Refused, naming both; "Business Owner responsibility cannot be given." | Not run |
| CR8 | Final provisioning | Raise a WM or FA request nominating ib.wm; before final approval add ib.wm to RENORYS-TEST-IB-GA-Bankers (EXT type) or a barred group | Provisioning fails with the policy message; nothing created; audited. Remove ib.wm afterwards | Not run |
| CR1 | Creation restriction | Settings → Workspace creation restrictions shows RENORYS-TEST-IB-GA-Bankers → External Collaboration. As ib.ga.banker (and ib.ga.banker.nested), open Create workspace; as ib.fa, check EXT is still offered | External Collaboration isn't offered; a request raised anyway is refused | Not run |
| IA1 | Initial approval | Settings → Initial governance approval shows division WM → RENORYS-TEST-IA-WM-Approvers. As ib.wm, request a WM workspace; ib.wm.approver approves first, then the owners. Also check a non-member can't decide the first stage, and a GA workspace has no initial stage | The first stage is "Initial governance approval (…)", decided by a group member (not the requester or a nominee); then Primary, then Secondary | Not run |
| IA2 | EXT initial approval | Add a rule for template External Collaboration and request an EXT workspace | The initial approval comes before the owners | Not run |

## Workspace Renewal & Recertification (26 Dec, branch `feature/information-barriers`, Part 10)

Run each in both Modern and Classic.

| # | Feature | Do (signed in) | Expect | Status |
|---|---|---|---|---|
| RR1 | Certifications is oversight | As a Business Owner, open Certifications → Review & Renew on an owned workspace | The renewal page opens; no sign-off dialog anywhere | Not run |
| RR2 | Access Reviews | My Tasks → Access Reviews | No Sign off button; Review & Renew opens the renewal | Not run |
| RR3 | Loophole closed | Complete nothing; check Certifications and the workspace's due date | Nothing is certified outside the renewal; the date moves only when the renewal is completed | Not run |
| RR4 | Outstanding issues | Renew a workspace with an invalid owner or person (test account), or with a scan block | Completion is refused; the renewal stays outstanding; due date unchanged; not "Certified" | Not run |
| RR5 | No manual escalation | As a Business Owner, open the renewal page | No Escalate button; Complete renewal is the only way to finish | Not run |
| RR6 | Administrator oversight only | As a governance administrator, open Certifications and a workspace's renewal | Certifications shows Oversight (no Review & Renew); the renewal page is read only, with no Complete renewal | Not run |
| RR8 | Overdue → lock → temporary unlock → renew | Demo Controls → Overdue with a real lock on a UAT workspace; as Service Administrator unlock it temporarily with a ticket and justification; as the Business Owner complete the renewal | Escalation email to the escalation contacts and the site locked. The temporary unlock restores normal access with permissions unchanged (audited). After the renewal the site stays unlocked | Not run |
| RR9 | Temporary unlock expires | As RR8, but don't renew before the unlock period ends | Locked again automatically by the lifecycle job; re-lock email | Not run |
| RR7 | Emails | Settings → Email templates; then wait for a lifecycle pass on a due workspace | No Certification due / overdue templates; the renewal templates keep their customised content and branding; owners receive only renewal notices | Not run |

## Controlled ownership and permission management, Phase 1 (27 Dec, branch `feature/information-barriers`)

Specification: `docs/design/controlled-ownership.md`. Phase 2 approved 27 Dec: controlled ownership is configured on
the UAT API for the three test workspaces only (revision `--0000097`); every other workspace keeps native ownership. CTL1 to CTL4 can be run now; CTL5 onwards need the three pilot workspaces (Phase 2: IT-ProjectOrion-INT, IT-ProjectAtlas-CONF, IT-ProjectHorizon-EXT).
Run renewal rows in both Modern and Classic.

**Pilot list changed 27 Dec (evening).** `RENORYS_OWNERSHIP_PILOT_WORKSPACES` on the UAT API is now
IT-ProjectOrion-INT, IT-ProjectAtlas-CONF, IT-ProjectPhoenix-CONF, IT-ProjectMercury-EXT:
- IT-ProjectMercury-EXT replaces IT-ProjectHorizon-EXT, which was never created.
- IT-ProjectPhoenix-CONF is the Microsoft Team pilot. IT-ProjectAtlas-CONF stays in the list unchanged but can no
  longer be requested: the project name ProjectAtlas is already used in IT by IT-ProjectAtlas-INT (rule NR1).
- IT-ProjectOrion-INT (created and secured 27 Dec) is unchanged.
- IT-ProjectApollo-CONF (created 27 Dec, 21:34) was never in the list, so it has native ownership and no
  controls: see `docs/design/apollo-controlled-ownership-rca.md`. Do not use it for these tests.

**Signed-in UAT results, 27 December 2026 (product owner).** Controlled Ownership was tested signed in on all
three templates: IT-ProjectOrion-INT (SharePoint Site), IT-ProjectPhoenix-CONF (Microsoft Team) and
IT-ProjectMercury-EXT (External Collaboration). **Business Owners cannot add users through the native Microsoft 365
interfaces.**

Supporting evidence, read at 23:40Z:
- Provisioning: all three Completed, and the securing step confirmed every control before release (Orion 4,
  Phoenix 5, Mercury 4).
- Graph read-back (Azure CLI administrator, read-only): on each pilot the only owner is the Technical Owner; the
  only members are the two Business Owners; there are no guests.
- Technical Owner sign-ins: 0.

Remaining scenarios and the rollout proposal: `docs/design/controlled-ownership-rollout-plan.md` §2.

| # | Feature | Do (signed in) | Expect | Status |
|---|---|---|---|---|
| CTL1 | Existing workspaces unaffected | Open Administration → Ownership reconciliation, and Manage Workspace → Ownership on any existing workspace | Model native, not enforced; nothing proposed; no native controls listed | Not run |
| CTL2 | Lists scanned | Manage Workspace → Unique permissions → Scan, on a workspace with a non-library list that has unique permissions | Lists and list items listed, with the Lists / List items filters; wording "lists and libraries" | Not run |
| CTL3 | Renewal: item-by-item recertification | As a Business Owner, open the renewal of a workspace with unique permissions (e.g. NonRenSpaceTeams, 2 items) | Each item listed with who and how it differs; completion blocked until each is marked; Needs remediation shows the Service Desk instructions; after completion the items are still there (rescan) and the audit has the decisions | Not run |
| CTL4 | Renewal: scan freshness | Open a renewal whose scan is older than 24 hours, or never scanned | Page opens at once; "A fresh scan is running"; Check again shows the new results | Not run |
| CTL5 | Pilot creation | Request, in division IT: Project Phoenix (Microsoft Team, Confidential) and Project Mercury (External Collaboration, External Limited), giving IT-ProjectPhoenix-CONF and IT-ProjectMercury-EXT. The summary must show the exact names; no naming conflict. (IT-ProjectOrion-INT already done) | Group owner is the technical identity only; Business Owners added as members by the securing step, after the controls are confirmed (NPG1); any other new workspace still native, with no securing step | **Pass 27 Dec** (signed in). Phoenix `req-2aac6d0ea6a1` completed on retry at 23:32Z; Mercury `req-45004a8856a6` completed at 23:37Z. Graph: Technical Owner the only owner, 2 Business Owners as members, on all three pilots |
| CTL6 | Preview and reconcile | Ownership reconciliation → Preview on each pilot | Since G1, every control already In place after provisioning; nothing to reconcile. If the securing step failed, the request is Failed and the workspace isn't listed | Not run (ready to request) |
| CTL7 | Ordinary owner can't bypass | T1 to T9 and T8a/T8b of the feasibility review, as Owner A | As specified; private channels blocked by the Team setting and the tenant policy | Not run (ready to request) |
| CTL8 | RENORYS still works, incl. EXT guests | T10 to T12 | Access granted through RENORYS; guest added to IT-ProjectMercury-EXT | Not run (ready). Mercury has no guests yet |
| CTL9 | BAU exception recertified | T13 to T15 | Folder permission listed; marked Needs remediation; nothing removed | Not run (ready to request) |
| CTL10 | Rollback | Roll back one pilot | Controls restored to the recorded values; Business Owners native owners again | Not run (ready to request) |
| CTL11 | Owner replacement through RENORYS | On each pilot, replace the Secondary Business Owner (Manage Workspace → Owners), then transfer Primary | New owner added as a Microsoft 365 **member** (Edit), never as a native owner. The former owner is handled as RENORYS records it. Graph: Technical Owner still the only owner; audit shows the change | Not run |
| CTL12 | Owner leaves | A Business Owner's account is disabled (test account) | Workspace flagged for an owner replacement as on native workspaces; the Technical Owner remains the native owner; no native ownership change | Not run |
| CTL13 | Last-owner rule | Try to remove the only remaining Business Owner | Refused by RENORYS, as on native workspaces; the Technical Owner does not count as a Business Owner | Not run |
| CTL14 | Guest removal on EXT | Remove the Mercury guest through Guest Access; then as the guest open the site | Guest removed from the group; access refused; no Request access option | Not run |
| CTL15 | Technical Owner fail-fast | (Already observed 22:22, before the account was enabled.) Re-check only if the account is ever disabled again: request a controlled Team | Request fails in about 1 second with the Technical Owner message; nothing created | Pass 27 Dec 22:22 (before enabling) |
| CTL16 | Teams owner-only features | As Business Owner A on Phoenix: try to add an app, create a tag, create a shared channel, edit team settings | Refused (they're members). Record each; the impact goes to the rollout plan's exception handling | Not run |
| CTL17 | Lifecycle on a controlled workspace | Renewal, archive and restore, and deletion request on a pilot. Also: what happens to native access requests still pending when access requests are turned off | Same behaviour as on a native workspace; controls and ownership intact after restore; pending requests outcome recorded | Not run |

### Project name unique within a division (27 Dec, evening)

| # | Scenario | Do (signed in) | Expect | Status |
|---|---|---|---|---|
| NR1 | Same project, other classification | Request in IT: Project Atlas, Microsoft Team, Confidential (IT-ProjectAtlas-INT exists) | Refused before submission: "The project name ProjectAtlas is already used in the IT division by IT-ProjectAtlas-INT …"; no request saved | Not run |
| NR2 | Same project, other template | Request in IT: Project Orion, External Collaboration (IT-ProjectOrion-INT exists) | Refused, naming IT-ProjectOrion-INT | Not run |
| NR3 | Same project, other division | Request in IT: Project Horizon, Internal (only GA-ProjectHorizon-CONF exists) | Allowed: names in other divisions don't conflict | Not run |
| NR4 | Open request holds the name | Submit IT Project X (awaiting approval), then request IT Project X with another classification | Refused, naming the open request | Not run |
| NR5 | Existing similar names untouched | Open Manage Workspaces | No workspace renamed or deleted; existing similar names (e.g. IT-ProjectAtlas-INT) unchanged | Not run |

### No native permission granting (requirement of 27 Dec; specification section 9)

Run every row as **Owner A** and as a **member**, on each pilot. Before each row, take a baseline: a RENORYS
unique-permissions scan, and the group's owners and members read in Graph. Each row has three parts:
- **UI:** try it in SharePoint, Teams, Outlook, My Groups or My Account.
- **Direct:** try it through a `_layouts` address, or the SharePoint REST API from the browser console as the same
  user. Graph Explorer may be used only if it is already consented; give no consent.
- **Check:** scan again and re-read Graph.

**Pass** means nothing changed at the Check, not that a button was hidden.

Columns: **Orion** = IT-ProjectOrion-INT (SharePoint Site), **Atlas** = IT-ProjectPhoenix-CONF (Microsoft Team;
column name kept, Phoenix replaces Atlas), **Horizon** = IT-ProjectMercury-EXT (External Collaboration; column
name kept, Mercury replaces Horizon).

G1, G2 and G3 are built and deployed to UAT (27 Dec), so the controls should already be in place when each pilot
completes provisioning, before anyone is told about it.

| # | Scenario | Do (signed in) | Expect | Orion | Atlas | Horizon |
|---|---|---|---|---|---|---|
| NPG1 | Controls in place on release (G1) | Request and approve the pilot; watch its steps; then read Ownership reconciliation → Preview | Step "Applying and confirming controlled ownership settings before release" succeeds before the completion notice. In Graph, the Business Owners appear as members only after it. Preview: every control In place, nothing to reconcile; a run from "Provisioning service" is listed | Pass (step: 4 controls confirmed; Preview not yet opened) | Pass (5 controls; members confirmed after 3 s) | Pass (4 controls; members confirmed after 8 s) |
| NPG2 | Default link is existing access (G2) | Share and Copy link on a document | The default is "People with existing access"; a colleague who has access opens it; the Check shows no new permission | Not run | Not run | Not run |
| NPG3 | Existing-access link to someone without access | Send an existing-access link to the outsider | Outsider is refused; no access is granted; no Request access option (NPG11) | Not run | Not run | Not run |
| NPG4 | Organisation-wide link refused (G3) | UI: try "People in your organisation". Direct: REST `ShareLink` with `linkKind` 2 and 3 | Not offered or refused; the REST call fails; no link at the Check | Not run | Not run | Not run |
| NPG5 | "Anyone" link refused | UI: try "Anyone". Direct: REST `ShareLink` with `linkKind` 4 and 5 | Not offered and refused (classification sharing level); no link at the Check | Not run | Not run | Not run |
| NPG6 | Specific people, without access | UI: Share → Specific people → the outsider; also Add people. Direct: REST `ShareObject` or `UpdateDocumentSharingInfo` | Refused; record exactly what the interface says; the outsider has no access; no unique permission | Not run | Not run | Not run |
| NPG7 | Specific people, already has access (gap G5) | UI: Share → Specific people → a colleague who already has access | Record whether it is refused. If allowed: nobody new gains access, and the scan lists the sharing link so it appears at renewal | Not run | Not run | Not run |
| NPG8 | Direct permission grant | UI: Manage access, Advanced permissions, Stop inheriting. Direct: `/_layouts/15/user.aspx`; REST `breakroleinheritance` and `roleassignments/addroleassignment` on a folder and an item | Access denied every time; no unique permission at the Check | Not run | Not run | Not run |
| NPG9 | Membership changes | UI: add, remove and promote members in Teams (Phoenix), Outlook, My Groups, My Account and SharePoint "Add members". Direct: REST add a user to the site's Members and Owners groups | Refused everywhere; Graph owners and members unchanged | **UI, Business Owner: Pass** (signed in, 27 Dec); Graph unchanged. Member role and Direct: not run | **UI, Business Owner: Pass**; Graph unchanged. Member role and Direct: not run | **UI, Business Owner: Pass**; Graph unchanged (no guests). Member role and Direct: not run |
| NPG10 | Native guest invitation | UI: add a guest in Teams, Outlook and SharePoint sharing. Direct: REST share with a guest address | Refused; no guest added or invited (Entra and group read) | Not run | Not run | Not run |
| NPG11 | Access requests off | As the outsider, open the site and a document address | No Request access option; nothing in the site's access requests; directed to RENORYS (Find & Request Access) | Not run | Not run | Not run |
| NPG12 | Private channel creation | As Owner A and member, try to create a private channel; read the tenant policy assigned to them (read only) | Blocked by the Team setting and the tenant policy | Not applicable | Not run | Not applicable |
| NPG13 | Grants through RENORYS still work | Grant a member through Manage Workspace. On Mercury, also add the existing guest through Guest Access | Access granted and audited; the Mercury guest is added | Not run | Not run | Not run |
| NPG14 | Existing and Service Desk permissions preserved | The BAU SharePoint administrator gives one folder unique permissions (authorised exception); then open the renewal | Folder kept; listed in the scan and at renewal for recertification; nothing removed | Not run | Not run | Not run |
| NPG15 | Privileged change detected | A SharePoint administrator adds an owner or turns members' sharing back on directly | Shown as *reconciliation required* on the next read; nothing reverted automatically | Not run | Not run | Not run |
| NPG17 | Failed request retried safely | Retry the failed IT-ProjectOrion-INT request (failed 27 Dec, 16:08: members not yet shown 0.7 s after being added) | Completes. The step reads "confirmed" (with seconds waited, if any). In Graph: one group and one site; owners the technical identity only; CloudAventa and Aisha Rahman members once each. One completion notice. Audit: "retried", "controls confirmed", "Business Owners added", "created workspace" | Not run | Not applicable | Not applicable |
| NPG16 | Rollback restores everything, including G2 and G3 | Roll back one pilot's run | Every control back to its recorded value; Business Owners native owners again | Not run | Not run | Not run |

## Earlier 24 December items still pending

| # | Feature | Where | Status |
|---|---|---|---|
| S1–S9 | Session stability and identity isolation | `DEMONSTRATION-ACCEPTANCE-CHECKLIST.md` | Not run |
| R1 | Workspace and Guest User Governance Reports | `reports/governance-reports-acceptance-tests.md` | Not run |
| A1 | RBAC correction: AI & Platform for Service Administrators only | Sign in as a Workspaces Administrator; AI & Platform not shown | Not run |
| CT1 | Certifications classification column; "Awaiting first certification" | Certifications page | Not run |

## Technical Owner identity hardening (27 Dec; `docs/design/technical-owner-identity.md` §5)

Done by an Entra administrator in this order. RENORYS has no Conditional Access or user-management permission.

| # | Step | Expect | Status |
|---|---|---|---|
| TOI1 | Account check | No roles, no eligible roles, no groups, no authentication methods; still disabled | Partly verified 2026-12-27 (read-only): no groups, no active roles, no licence, password unchanged since creation. Eligible roles and methods can't be read with the CLI token; admin reports none. Confirm in the portal |
| TOI2 | Policy in Report-only | "RENORYS – Block Technical Owner (UAT)": only that user, All resources, Block. No existing policy edited | Pass (admin, manual; config read back 2026-12-27). It is the only policy in the tenant |
| TOI3 | What If | Technical Owner: policy applies, result Block. An ordinary user and a break-glass account: policy doesn't apply | Pass. The admin's portal What If (Technical Owner Block; admin not affected), and Graph evaluate: applies and Block for Graph, SharePoint and Teams |
| TOI4 | Policy On, then account enabled | What If still Block; account enabled; no password revealed, no methods registered | Pass. Policy On (modified 23:06Z), account enabled, 0 sign-ins |
| TOI5 | Sign-in blocked | Test attempt refused (AADSTS53003); sign-in log names the policy | Approved 2026-12-27; for the administrator to run (temporary random password, used once, then reset and discarded) |
| TOI6 | Alert | The attempt raises the configured alert | Ready: sign-in export and alert rule created 2026-12-27 (approved). The TOI5 attempt will test it end to end; expect the email within about 5–20 minutes |
| TOI7 | Phoenix retried | Retry from the failed step: Teams enabled, controls confirmed, Business Owners added as members; no Technical Owner sign-in in the logs | **Pass 27 Dec.** Teams enabled 23:31Z; 5 controls confirmed; members confirmed after 3 s; 0 Technical Owner sign-ins |
| TOI8 | Mercury created | IT-ProjectMercury-EXT completes with the securing step; then CTL and NPG rows | **Pass 27 Dec.** Completed 23:37Z; 4 controls confirmed; 0 Technical Owner sign-ins |

## Settings redesign and Controlled Ownership configuration (28 Dec; decisions S1–S5)

Specification: `docs/design/settings-information-architecture.md` §10 and `docs/design/controlled-ownership.md` §2.
Local results: API suite and `e2e/tests/settings-redesign.spec.ts` passed (local only). Run each row signed in to UAT.
For the access rows use a Workspace Administrator, a Business Owner and an ordinary user who isn't a Service
Administrator.

| # | Check (signed in) | Expect | Status |
|---|---|---|---|
| SET1 | Administration › Settings as a Service Administrator, in Classic, Modern, Signature Light and Signature Dark | Settings navigation with the five groups and icons; one section at a time; main sidebar unchanged; no Theme row (account menu still has it) | Not run |
| SET2 | Each section once: open, check the values are the ones in use before the change | Every value as before the redesign; nothing lost or reset | Not run |
| SET3 | Change a value, then pick another section; then use the main sidebar; then reload the tab | "Unsaved changes" with Stay / Discard and leave each time (browser prompt on reload); Stay keeps the draft; Discard and leave changes nothing | Not run |
| SET4 | Change and Save one section with a reason; check the audit log | Saved; audit entry as before for that setting | Not run |
| SET5 | Workspace renewal & recertification: change a certification interval and save; check Access requests & approvals | The interval changes only here; no "Certify … every" rows anywhere; Policies shows the policy read-only with "Change … in Settings" | Not run |
| SET6 | Settings › Controlled Ownership | Shows the saved (seeded) configuration: Named workspaces only, the four UAT names, Orion, Phoenix and Mercury controlled; Technical Owner configured | Not run |
| SET7 | Controlled Ownership: change the batch size (or add a name), save with a reason, then put it back | "No existing workspace was converted"; controlled count unchanged; audit "changed the Controlled Ownership configuration"; Graph owners of existing workspaces unchanged | Not run |
| SET8 | As a Workspace Administrator, a Business Owner and an ordinary user: open `/?view=settings&section=controlled-ownership` | Settings is not offered and doesn't open | Not run |
| SET9 | As the same users, call `GET /api/v1/governance/features`, `/governance/controlled-ownership` and `/lifecycle-policy` with their own sign-in token (for example by replaying one of the app's requests from the browser's developer tools) | 403 for each. A call with no token gets 401 | Not run |
| SET10 | As an ordinary user: create an External Collaboration workspace request; open a group name in Manage Workspaces | Partner-domain question and enhanced group view behave as configured (runtime flags) | Not run |
| SET11 | Controlled Ownership: change something, try Save; then Preview impact; change the draft again | Save stays disabled until previewed; the impact panel shows 0 converted, the new-workspace rule, adoptable changes and recent requests; changing the draft asks for a new preview | Not run |
| SET12 | Included and Exempt: search the picker by name, template and division; try to exempt a controlled workspace | Matching existing workspaces listed; controlled ones are disabled for exemption ("roll back first"); the approver is chosen from the directory | Not run |
| SET13 | Divisions: switch between All divisions and Chosen divisions; choose Chosen with none selected and preview | All divisions hides the chips and says it includes future divisions; Chosen with none is refused | Not run |
| SET14 | Enable in UAT: mode New workspaces, SharePoint Site, Microsoft Team, External Collaboration, All divisions; preview, then save with a reason | Impact says 0 converted; saved; Orion, Phoenix and Mercury still controlled; other existing workspaces' Graph owners unchanged | Not run |
| SET15 | After SET14, request a new SharePoint Site, a Microsoft Team and an External Collaboration workspace in two different divisions; approve and provision | Each created with the Technical Owner as sole owner and the Business Owners as members; a creation restriction or Information Barrier still refuses where it applies | Not run |
| SET16 | `GET /health` on the UAT API | `controlledOwnership: ok` (a database outage shows `unavailable`, Settings shows the red banner and new requests are refused, not created native) | Not run |

## Governance findings and renewal status (28 Dec; `docs/design/governance-findings-and-renewal-status.md`)

Local results: API suite and `e2e/tests/renewal-findings.spec.ts` passed (local only). Run each row signed in to UAT.

| # | Check (signed in) | Expect | Status |
|---|---|---|---|
| GFR1 | My Tasks → Access Reviews as a Business Owner of PermCheck, Project Mercury or GramaProject | Findings shown (New / Reviewed / Authorised) with the real renewal date; status Not due / Upcoming / Certified, not Due, unless the date says so | Not run |
| GFR2 | Click each filter; compare with Home's "Access reviews due" and "New governance findings to review" | Each Home figure equals the filter it opens; the five statuses add up to All | Not run |
| GFR3 | Mark findings reviewed on one workspace | Note says the renewal date is unchanged; the workspace leaves Needs attention; renewal date, status and lock unchanged; audit "reviewed the governance findings of"; no new entry under Recent sign-offs | Not run |
| GFR4 | After GFR3, add a unique permission or guest in SharePoint and scan | The workspace is back under Needs attention with only the new item marked New | Not run |
| GFR5 | Complete Review & Renew on a due workspace | Certified; its findings become Reviewed / Authorised | Not run |
| GFR6 | The four themes | Badges readable and distinct (Not due grey, Upcoming blue, Due amber, Overdue red, Certified green) | Not run |
| GFR7 | Lifecycle job on a workspace with findings but a future date | No escalation, notice or lock; only an overdue renewal is escalated or locked | Not run |

## Renewal tasks, groups, button states and navigation (28 Dec; `docs/design/renewal-navigation-and-groups.md`)

Local results: API suite 2013 passed, 38 skipped; `e2e/tests/renewal-navigation.spec.ts` and `renewal-findings.spec.ts` passed (local only). Run each row signed in to UAT.

| # | Check (signed in) | Expect | Status |
|---|---|---|---|
| RNG1 | My Tasks → Access Reviews as the CloudAventa Service Administrator (owner of nothing) | No workspace renewal tasks; Home "Access reviews due" 0; Administration → Certifications still lists the estate | Not run |
| RNG2 | Same as a Primary or Secondary Business Owner (e.g. of FIN-HisWays-EXT: aisha.rahman) | Their own workspaces only, with Review & Renew enabled | Not run |
| RNG3 | Open FIN-HisWays-EXT's renewal as someone who isn't its owner (Certifications) | "View only" banner with the reason; every disabled control shows why on hover | Not run |
| RNG4 | Renewal of a workspace with an Entra security group: Groups with access | Name, permission level and source shown; Keep / Remove where RENORYS can remove it, otherwise the reason and the Service Desk route | Not run |
| RNG5 | Remove one group and complete the renewal | The group loses access to this workspace only; Entra group, its membership and other workspaces unchanged; audit "removed a group's access to" | Not run |
| RNG6 | Keep / Remove, Still appropriate / Needs remediation in all four themes | Selected = solid fill with a tick; unselected = plain; disabled = faded with a reason | Not run |
| RNG7 | Complete renewal with classification confirmed and nothing else outstanding | Button enabled; before that, hovering lists what is missing | Not run |
| RNG8 | From Access Reviews (tab All, a search typed) open Review & Renew, choose something, click Back | Breadcrumb My Tasks › Access Reviews › Renew …; asked before leaving; Back returns to tab All with the search kept | Not run |
| RNG9 | Same from Certifications and Policy Violations; guest renewal from Guest Users | Back returns to each originating page | Not run |
| RNG10 | Home (administrator dashboard) Needs attention | No "View all"; each line opens its own filtered list with the same figure | Not run |
| RNG11 | During a renewal, Change owner on a valid Business Owner and nominate someone | "Ownership change asked"; the old owner stays until the nominee accepts; after acceptance the workspace is in the new owner's My Tasks and not the old owner's | Not run |
| COA1 | As Cloud Aventa, open My Workspaces | IT-ProjectMercury-EXT shows "Primary Business Owner", "Microsoft 365: Member — …" and **Manage** (like Phoenix and Orion) | Not run |
| COA2 | On a Controlled Ownership workspace you own, add a guest, then reopen My Workspaces straight away | The row keeps **Manage**; no "Owner — Multiple sources" | Not run |
| COA3 | Manage Workspaces → Mercury → Members | Business Owners read "In Microsoft 365: a member (Edit)"; the Owners group lists only the Technical Owner; Cloud Aventa, Aisha and the guest are in the Members group | Not run |
| COA4 | Members → Refresh after adding a guest | "Read from Microsoft 365 at hh:mm"; the guest appears in the Members group (it can take a minute in Microsoft 365) | Not run |
| COA5 | Export My Workspaces | A Business Ownership column | Not run |
| TAX1 | As a Service Administrator, open Administration → Taxonomy → Division | Name, Code and Status columns: 7 active (IT, GA, WM, FA, FIN, HR, COMP) and Redburn (RBN) deprecated; each row's ⋯ has Edit, Deprecate or Reactivate, and Delete permanently | Not run |
| TAX2 | Add division with a unique short code typed in lower case (e.g. `uatx`) | Stored as UATX, Active; audited | Not run |
| TAX3 | Create Workspace → division step | The new division is offered as "Name (UATX)" without a redeploy; RBN is not offered | Not run |
| TAX4 | Deprecate the new division, then reopen Create Workspace | It is no longer offered; a workspace already using it keeps its division (details and report show "Name (CODE)") | Not run |
| TAX5 | Add a division with code RBN | Refused: RBN is held by the deprecated Redburn, with a Reactivate Redburn button | Not run |
| TAX6 | Reactivate the new division | Offered again in Create Workspace | Not run |
| TAX7 | API: submit or policy-check a workspace with a deprecated division code | Refused: "… is deprecated in Taxonomy and can't be used for new workspaces" | Not run |
| TAX8 | Edit a division's short code | Note that existing workspaces, URLs and groups keep their names; the old code is listed under Former codes and can't be reused | Not run |
| TAX9 | Delete permanently: on Redburn (used by 2 workspaces), then on an unused deprecated test division | Redburn: refused, it stays deprecated for history; the unused one is deleted and audited | Not run |

## Home dashboard consistency and unique permissions (27 Dec, evening)

Specification: `docs/design/home-indicators-consistency.md` §6 and `docs/design/unique-permissions-reliability.md`.
Run each H row as an administrator, in Modern, Signature Light and Signature Dark (Classic Home already used the
server counters). An ordinary Business Owner's Home is the personal Home; check H9 for them.

| # | Check (signed in) | Expect | Status |
|---|---|---|---|
| H1 | Needs attention → Policy violations | Number = Policy Violations "All"; "in N workspaces" = workspaces affected; AI agent findings on their own line (only if licensed for Agents), opening Agent Findings | Not run |
| H2 | Platform overview "N workspaces with violations" | Workspaces only, no agents; Active agents tile hidden without the Agents module | Not run |
| H3 | Unique permissions | Number = Access Governance, filter "Unique permissions", opened already filtered; "n unknown (no completed scan)" shown apart, never as 0 | Not run |
| H4 | Access reviews due | Number = My Tasks → Access reviews, Due | Not run |
| H5 | Workspace Renewal & Recertification due | Opens Certifications on "Due for me"; the tab count = the number | Not run |
| H6 | Approvals pending | Number = My Tasks → Approvals | Not run |
| H7 | Resolve one violation, wait 30 s, refresh | Both numbers fall by one | Not run |
| H8 | A figure the server doesn't give | "—", never 0 | Not run |
| H9 | Business Owner | Manage Workspaces → "Unique perms" and "Unknown" come from permission scans; a workspace with a failed scan is Unknown | Not run |
| UP1 | Workspace → Unique permissions after a fresh scan | "Granted directly on the site" lists only principals other than the site's Owners, Members and Visitors groups; "Not determined" before a rescan; the note on group membership | Not run |
| UP2 | Excel export | Site permissions sheet has "Granted"; summary has "Direct site permissions" and "Group membership changes" | Not run |
| UP-E1–E9 | Real Microsoft 365 test on a disposable workspace | As `unique-permissions-reliability.md` §8 (needs a disposable workspace and approval for the permission changes) | Not run |

## Known issues (not blocking)

- **Resolved 27 Dec, 23:32Z:** the Technical Owner was enabled behind its blocking policy, and Phoenix completed
  on retry. The original note follows.
- **Controlled Teams need an enabled technical owner (27 Dec).** IT-ProjectPhoenix-CONF failed at "Enabling
  Microsoft Teams": Microsoft requires an enabled group owner, and the account "RenSpace Technical Owner (UAT)" is
  disabled. Commit e7fa222 makes RENORYS stop before creating anything (and never retry it). Phoenix stays Failed,
  with its group (technical owner only, no members) kept, until the account is enabled; then "Retry from the
  failed step". IT-ProjectMercury-EXT (no Team) is not affected.

- e2e `manage-workspace.spec.ts:144` expects a "Reclassify" menu item, which is now a button. The
  test is stale; the product is not affected.
- Classic at 390 px: the Manage Workspace guest access section is wider than the screen
  (pre-existing).
