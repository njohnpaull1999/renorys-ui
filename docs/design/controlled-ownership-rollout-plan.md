# Controlled Ownership: proposed rollout plan

27 December 2026 · Branch `feature/information-barriers` · **Proposal for approval. Nothing in it is enabled.**

Wider enforcement and Production changes need separate approval. Today Controlled Ownership applies only to the
UAT pilot workspaces named in `RENORYS_OWNERSHIP_PILOT_WORKSPACES`. Specification: `controlled-ownership.md`.
Technical Owner requirements: `technical-owner-identity.md`.

---

## 1. Where we are (CloudAventa UAT, 27 December 2026)

| Template | Pilot | Provisioned and secured | Signed-in result (product owner) |
|---|---|---|---|
| SharePoint Site | IT-ProjectOrion-INT | Completed. 4 controls confirmed before release | Business Owners can't add users through native Microsoft 365 interfaces |
| Microsoft Team | IT-ProjectPhoenix-CONF | Completed after the Technical Owner was enabled. 5 controls confirmed | As above |
| External Collaboration | IT-ProjectMercury-EXT | Completed. 4 controls confirmed | As above |

**Graph read-back, 23:40Z.** On all three pilots:
- the Technical Owner is the only owner;
- the only members are the two Business Owners;
- there are no guests.

The Technical Owner made no sign-ins during provisioning. It is blocked by its own Conditional Access policy, and
every sign-in attempt raises an alert (`technical-owner-identity.md` §7).

**Not yet tested** are the deal sites (GADD, Five Arrows), the DMS workspace, adopting an existing workspace,
rollback, and the scenarios in section 2.

## 2. Remaining test scenarios (exit criteria for the pilot)

Every row is in `UAT-OUTSTANDING-TEST-REGISTER.md`. Run each as Owner A and as a member, through the
interface, directly, and then a read-back of what changed. A pass means nothing changed, not that a button was
hidden.

| Area | Rows | What is still open |
|---|---|---|
| Sharing links | NPG2–NPG7, NPG11 | Default link is People with existing access. Organisation and Anyone links refused, in the interface and by REST. Specific-people links to an outsider refused. **G5:** a Specific-people link to someone who already has access (Microsoft documents no control). Access requests off |
| Unique permissions | NPG8, NPG14, CTL2, CTL3, CTL9, UP1, UP-E1–E9 | Break inheritance and direct grants refused by REST. A Service Desk exception is kept, scanned and recertified at renewal, and nothing is removed |
| Membership (remaining parts) | NPG9 | Your interface result is recorded. Still open: the member role, the direct REST routes (Members and Owners groups), and promotion to owner |
| Owner replacement | CTL11–CTL13 (new) | Primary or Secondary Business Owner replaced through RENORYS: the new owner becomes a **member**, never a native owner, and the old owner is removed or stays as RENORYS decides. Owner leaves the organisation. Last-owner rules |
| Guest access | NPG10, NPG13, CTL8, CTL14 (new) | Native guest invitation refused (Teams, Outlook, SharePoint, REST). Existing guest added to Mercury through RENORYS Guest Access. Guest removed through RENORYS. Guest's Request access refused |
| Technical Owner security | TOI1, TOI5, TOI6, CTL15 (new) | Portal check of eligible roles and methods. Live blocked sign-in (AADSTS53003) and the alert email. Disabled-account fail-fast on a new Team (tested 22:22, before enabling). P1 licence |
| Teams-specific | NPG12, CTL16 (new) | Private channel creation blocked. Business Owner impact recorded: owner-only Team features (apps, tags, shared channels, team settings) |
| Drift and rollback | NPG15, NPG16, CTL6, CTL10 | An administrator's direct change shows as *reconciliation required*. Roll back one pilot fully, then re-secure it |
| Lifecycle | CTL17 (new) | Renewal, archive and restore, and deletion on a controlled workspace work as on a native one |

**Exit:**
- every row above passes on the three tested templates;
- G5's outcome is accepted;
- rollback is proved;
- the Technical Owner live test and alert pass.

## 3. Configuration through Service Administration (replaces the hard-coded list)

**Today.** Two values are environment settings on the API:
- `RENORYS_OWNERSHIP_MODEL`;
- `RENORYS_OWNERSHIP_PILOT_WORKSPACES`, a list of workspace names.

Changing them needs a redeployment, and the list doesn't scale.

**Proposed.** A *Controlled Ownership* page in Service Administration, stored in the existing `app-settings`
record. That record is JSON, as used for approval overrides and guest domain policy, so **no database migration**
is needed.

| Setting | Values | Notes |
|---|---|---|
| Mode | Off · Named workspaces only · New workspaces · New and adopted | Off by default. "Named workspaces only" is today's pilot behaviour |
| Templates | One switch each: SharePoint Site, Microsoft Team, External Collaboration, GADD Deal Site, Five Arrows Deal Site, DMS Workspace | A template can be switched on only after its own pilot passed (section 4) |
| Divisions | All, or a chosen list | For phased waves |
| Included workspaces | Workspace ids, picked from the inventory | Replaces the name list. A new workspace is matched by its requested name until it has an id |
| Exempt workspaces | Workspace, reason, approver, expiry date | Always win over every other setting. Reviewed at renewal (section 6) |
| Adoption batch size | A number, for example 5 | The most existing workspaces one adoption run may change |

**Safeguards:**
- **Deployment ceiling.** `RENORYS_OWNERSHIP_MODEL=business` and `RENORYS_TECHNICAL_OWNERS` stay environment
  settings. The page can't enforce anything unless the deployment allows it, and it can't change who the Technical
  Owners are. Identities stay a deployment security decision. Setting the model to `native` switches everything
  off whatever the page says.
- **Who can change it.** A new RBAC permission, `platform.ownership.configure`, for Service Administrators only.
  Every change is audited with the before and after values.
- **Preview before save.** The page shows how many new and existing workspaces the change would affect, by
  template, before it can be saved. Existing workspaces are never changed by saving: adoption is a separate,
  explicit run (section 5).
- **Fails closed.** If the record can't be read, the policy is Off for new workspaces, and the error is shown.
- **Seeding.** The current environment list is copied once into "Included workspaces". The environment list is then
  ignored, with a startup warning if it is still set.

**Build estimate:** settings record and policy, RBAC permission, Service Administration page, preview, audit,
tests. No Graph permission, tenant change or migration. Needs approval before it is built (decision D1).

**Built (28 December 2026, D1 approved with Settings decision S5), UAT only.** Settings › Controlled Ownership,
described in `controlled-ownership.md` §2. Differences from the proposal above:
- Stored in its own JSON records (kind `controlled-ownership`), not in `app-settings`. Still no migration.
- No new RBAC permission: reads and writes use the existing Service Administrator check (`may_configure`), as every
  other Settings section does (decision S2).
- Included and exempt workspaces are chosen from a searchable workspace picker (built 28 Dec, evening); a name can
  still be given for a workspace not requested yet.
- **Impact preview before saving: built 28 Dec 2026 (evening).** Save is refused unless the draft was previewed.
- **Not built: the bulk rollback action** named in D1 (deferred by the user, 28 Dec). Rollback stays one workspace at
  a time, from Ownership Reconciliation.
- If the configuration can't be read, Controlled Ownership **fails closed** (`controlled-ownership.md` §2): new
  requests that depend on it are refused, nothing is adopted, controlled workspaces stay protected. This replaces
  the earlier fallback to the environment list.
- **Divisions:** an explicit *All divisions* choice, which includes divisions added later.
- **UAT target (approved 28 Dec):** mode *New workspaces*, SharePoint Site, Microsoft Team and External
  Collaboration, All divisions, the four included names kept. Existing workspaces stay as they are until adopted
  through Ownership Reconciliation.

## 4. Rollout by template

| Wave | Scope | Gate |
|---|---|---|
| 0 | UAT pilots: Orion, Phoenix, Mercury | Section 2 exit criteria |
| 1 | UAT, **new** workspaces of the three tested templates, one division (IT) | Wave 0 passed; Service Administration configuration built and tested (D1); rollback proved |
| 2 | UAT, new workspaces of those templates, all divisions | Two weeks on Wave 1 with no unresolved drift or support issues |
| 3 | UAT, deal sites and the DMS workspace, each after its own pilot | Template pilot passed (below) |
| 4 | UAT, **existing** workspaces adopted in batches (section 5) | Waves 1–3 stable; owner communications approved (D4) |
| 5 | Production, repeating waves 1–4 | Separate Production approval; customer onboarding prerequisites P1–P8 (`technical-owner-identity.md` §6) met in Production |

**What each template needs:**

| Template | Container | Controls | Specific checks before it is switched on |
|---|---|---|---|
| SharePoint Site | Group site | 4 | Tested |
| Microsoft Team | Group and Team | 5 (adds private channels) | Tested. A Technical Owner pool is needed before about 900 controlled Teams (`technical-owner-identity.md` §4) |
| External Collaboration | Group site, External Limited | 4 | Tested for membership. Guest scenarios (NPG10, NPG13, CTL14) still open |
| GADD Deal Site | Group site, locked division | 4 | Pilot one deal site: deal-code fields, deal team membership through RENORYS, any deal-specific site features that need owner rights |
| Five Arrows Deal Site | Group site | 4 | As GADD |
| DMS Workspace | Group site | 4 | Pilot one: document sets, approval and publishing, and records work for Business Owners with Edit only. Any feature that needs Full Control (content types, library settings, retention labels) must go through RENORYS or the Service Desk |

**Standalone SharePoint sites** (no Microsoft 365 group), found in the inventory but not created by RENORYS, are
not in this plan. Their adoption would mean removing a Business Owner's direct Full Control, which is a
permission removal and is not authorised. If they are wanted later, that needs a separate proposal.

## 5. Adopting existing workspaces

Existing workspaces are never changed by configuration alone. Each is adopted by an explicit, previewed run:

1. **Select.** The adoption candidate list (Service Administration) shows workspaces in the enabled templates and
   divisions that are not exempt. Each has a readiness result:
   - unique-permission scan complete (yes, no or unknown; unknown blocks adoption);
   - Business Owners known and enabled;
   - native owners other than the Business Owners (these will lose ownership: shown by name);
   - guests;
   - existing sharing links;
   - Full Control held directly;
   - site collection administrators;
   - pending native access requests;
   - private or shared channels (not readable today: flagged as unknown for Teams).
2. **Notify.** The Business Owners get a notice an agreed number of days before (D4). It says what changes for them:
   Edit and member instead of owner, and access through RENORYS. It also says how to raise an exception.
3. **Preview.** Ownership reconciliation shows the exact changes and how each is undone.
4. **Reconcile** in batches no larger than the configured size. The order is existing behaviour:
   1. add the Technical Owner;
   2. move Business Owners from owner to member;
   3. remove other native owners only if approved (D5);
   4. apply the controls;
   5. read everything back.

   The previous values are recorded for rollback.
5. **Keep, don't remove.** Existing unique permissions, sharing links, guests and Service Desk exceptions are
   **kept**. They are listed for item-by-item recertification at the next renewal. Nothing is removed
   automatically.
6. **Verify.** Graph read-back; the workspace shows *Controlled* and no drift. Spot-check one workspace per batch
   signed in.

**Pending access requests** are not answered by RENORYS. Turning access requests off may hide them. Before
adoption, the readiness check lists them so the owner can deal with them first. What happens to requests that are
still pending must be verified in the pilot (CTL17).

## 6. Exception handling

| Exception | How it is handled |
|---|---|
| A workspace must stay native (for example a business-critical app needs owner rights) | **Exempt workspace** entry: reason, approver, expiry. Native model kept. Shown in reports and reviewed at every renewal |
| A Business Owner needs an owner-only feature once (Teams app, tag, shared channel, a library setting) | Today: a Service Desk request, done by an authorised administrator and audited. A temporary native ownership workflow is **not proposed** until approved (D6) |
| Item permissions approved through the Service Desk | Allowed by design. Scanned, shown at renewal, recertified. Never removed automatically |
| A privileged administrator changes ownership or a control | Detected as *reconciliation required* (section 7). Not reverted automatically unless D7 approves it |
| Full Control held directly, or site collection administrators | Reported as an exception at adoption and at renewal. Never changed by RENORYS |
| A Specific-people link to someone who already has access (G5) | If NPG7 shows Microsoft allows it, it is detected by the scan and recertified at renewal. It can't be prevented per site |
| The Technical Owner is unavailable (disabled, deleted, policy missing) | New controlled Teams fail fast with an explanation (built). The emergency procedure is TO7, by an authorised administrator, audited. RENORYS never signs in as it |

## 7. Reconciliation

- **On read** (built): every time a controlled workspace's ownership panel or reconciliation view is opened, its
  native owners and controls are read and compared.
- **Scheduled drift check** (proposed, D8). A light check of each controlled workspace: group owners and members
  plus the 4 or 5 controls. It doesn't scan unique permissions, so it is not an estate-wide unique-permission
  scan. It runs weekly by default, and the interval is configurable. Results:
  - appear in Needs attention on the Service Administrator's Home;
  - are emailed to the Service Administrators.
- **Report, don't revert** by default. Reconcile from the preview is the fix, run by a person. Automatic revert is
  a separate decision (D7).
- **Unique permissions** stay as today: scanned on demand and at renewal. The daily estate-wide scans that were
  not approved are not proposed.
- **Capacity:** controlled Teams per Technical Owner are counted, with a warning at 800 and a block at 900, once
  the pool change is approved (D9).

## 8. Rollback

| Level | How | Status |
|---|---|---|
| One workspace | **Roll back** on its reconciliation run. It restores each control to its recorded value, then native ownership exactly as the run changed it | Built. **Not yet proved signed in** (CTL10, NPG16): must pass before Wave 1 |
| One template or division | Turn it off in Service Administration: new workspaces are native again. Workspaces already controlled stay controlled until rolled back (one at a time, or with the bulk action) | Proposed (D1). The bulk rollback action is proposed with it |
| Everything | Set `RENORYS_OWNERSHIP_MODEL=native` on the API: no new workspace is controlled. Then bulk roll back if the existing ones must return to native | The environment switch exists. Bulk rollback proposed |
| Technical Owner compromise | The administrator disables the account; Conditional Access already blocks it, and the alert fires. Existing workspaces keep working. New controlled Teams fail fast until a replacement identity is configured | Built (fail-fast). Replacement-identity runbook to write |

Every rollback is audited. Nothing is deleted. Unique permissions and sharing links are not touched either way.

## 9. Decisions needed

| # | Decision |
|---|---|
| D1 | Build the Service Administration configuration (section 3) and the bulk rollback action, in UAT. **Configuration, impact preview, workspace picker and fail-closed loading built 28 Dec 2026; bulk rollback deferred** |
| D2 | Approve running the section 2 scenarios that need test accounts (outsider, guest, BAU administrator) and a disposable workspace for UP-E1–E9 |
| D3 | Pilot one GADD deal site, one Five Arrows deal site and one DMS workspace (new disposable workspaces) |
| D4 | Owner communication for adoption: wording and notice period |
| D5 | At adoption, whether native owners who are not Business Owners lose ownership (it removes access rights, so it needs explicit approval) or are reported as exceptions |
| D6 | Whether a temporary native ownership workflow is wanted (not proposed by default) |
| D7 | Drift: report only (recommended) or automatic revert |
| D8 | The scheduled drift check and its interval |
| D9 | The Technical Owner pool and capacity counting, before about 900 controlled Teams |
| D10 | G5: accept detection and recertification for Specific-people links to people who already have access, if NPG7 shows Microsoft allows them |

Also still open from earlier: the eight Controlled Ownership decisions awaiting individual review, the Technical
Owner P1 licence purchase, and the live blocked sign-in test.

## 10. Not done, and not to be done without approval

- No wider enforcement. The UAT pilot list is unchanged.
- No Production change.
- No new Graph permission or consent.
- No tenant-wide policy or Conditional Access change.
- No database migration.
- No removal of existing permissions, sharing links or guests.
