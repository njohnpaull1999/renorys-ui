# Administration › Settings: information architecture

28 December 2026 · Branch `feature/information-barriers` · **Approved (S1–S5) and implemented, 28 December 2026. UAT only.**
Section 10 records what was built and how it differs from the proposal; sections 1–9 are the proposal as approved.

Visual layout (interactive, in all four themes):
https://claude.ai/artifact/9cx9GMXg3A5keoQm5jJkuF (private to the product owner until shared).

## 1. Scope

- Settings stays **one page**: Administration › Service administration › Settings (`view=settings`). The main
  application sidebar is unchanged.
- Inside the page, a **secondary navigation** lists the configuration sections in groups. Only the selected section
  is shown.
- Ownership Reconciliation stays a separate operational page under Workspace administration. The Controlled
  Ownership section links to it.
- **No change** to:
  - configuration values, validation, audit history or enforcement logic;
  - who may change settings.
- Settings remain for Service Administrators only (section 5).
- One component serves Classic, Modern, Signature Light and Signature Dark, as today. Each theme's tokens style it.

## 2. Today

`components/shared/governance/settings-page.tsx` renders every card on one long page, in two columns:
- Connection, Microsoft 365 and Governance (read-only);
- Workspace requests (14 rows of mixed settings);
- Tenant sync;
- This app;
- Workspace locking and Service Desk;
- Information barriers, Creation restrictions and Initial governance approval
  (`access-policies-section.tsx`);
- Certification Demo Controls;
- Lifecycle policies.

The save behaviour is mixed:
- some rows save on change, with a reason prompt where audited;
- the access-policy cards and locking have Save, with a reason, and Discard;
- Lifecycle policies has one Save for the whole policy.

## 3. Proposed sections

| Group | Section | Contents | From |
|---|---|---|---|
| Workspace governance | Workspace requests | Override Approval; governance approval by workspace template; nomination exclusion list | Workspace requests card |
| | **Controlled Ownership** (new) | Deployment status (read-only); mode; templates; divisions; included and exempt workspaces; adoption batch size; mandatory controls (read-only); link to Ownership Reconciliation | Environment pilot list (rollout plan §3) |
| | Information Barriers | Segments; barrier rules | Information barriers card |
| | Creation & access restrictions | Entra group → templates its members may not create | Creation restrictions card |
| | Initial governance approval | Division, template, approving group | Initial governance approval card |
| | Access requests & approvals | Owner approvals; labels needing two owners; delegated approvers; access request expiry | Workspace requests card |
| Lifecycle management | Workspace renewal | Schedule per classification; escalation contacts; lock in SharePoint | Lifecycle policies (Workspaces) |
| | Guest lifecycle | Guest renewal schedule; invitations; inactivity; recovery; allowed and blocked domains; escalation; disable or delete guests | Lifecycle policies (Guests) |
| | Locking & Service Desk | Locking settings; Service Desk instructions | Locking card |
| External collaboration | Guest access & domains | Guest access domains (tenant policies or approved domains); ask for partner domains | Workspace requests card |
| Platform | Archive & migration | Microsoft 365 Archive, File Archive and migration modes; demonstration resets | Microsoft 365 card (mode rows) |
| | Tenant sync | Last runs; run now (an action) | Tenant sync card |
| | Connection & diagnostics | Read-only connection, Microsoft 365 and governance facts | Connection, Microsoft 365, Governance cards |
| | Display & features | Enhanced group view; live summary panel (read-only); theme (this browser only) | Workspace requests card; This app card |
| Testing & demonstration | Testing & demonstration | Approve new workspaces automatically; certification demo controls. Hidden where not allowed, as today | Workspace requests card; Certification Demo Controls |

**Icons (lucide):**

| Section | Icon |
|---|---|
| Workspace requests | FilePlus2 |
| Controlled Ownership | ShieldCheck |
| Information Barriers | ShieldAlert |
| Creation & access restrictions | Lock |
| Initial governance approval | ClipboardCheck |
| Access requests & approvals | UserCheck |
| Workspace renewal | CalendarCheck |
| Guest lifecycle | UserRoundCheck |
| Locking & Service Desk | LockKeyhole |
| Guest access & domains | Globe |
| Archive & migration | Archive |
| Tenant sync | RefreshCw |
| Connection & diagnostics | Activity |
| Display & features | SlidersHorizontal |
| Testing & demonstration | FlaskConical |

Theme colours for the icons:
- Signature themes: gold (`--sig-gold-text`);
- Modern: primary blue;
- Classic: muted grey.

## 4. Behaviour

- **One section at a time.** The section is in the address (`?view=settings&section=controlled-ownership`), so a
  link or a reload reopens it. An unknown section opens the first.
- **Save and Discard per section.**
  - Sections that save on change today get a draft with Save and Discard.
  - Where the API needs a reason (Override Approval, automatic approval, governance templates, archive and
    migration modes), the section's reason field is sent with each changed item. Items are saved in order, and the
    save stops at the first failure, saying which items saved.
  - The existing endpoints are used unchanged.
- **Lifecycle policy split.** Workspace renewal and Guest lifecycle each edit their own part of the one policy
  record. Save sends the stored policy with only that part changed. Validation, versions and history are
  unchanged.
- **Unsaved-changes warning:** when changing section, when using the main navigation (both shells' `navigate`
  consult a guard), and on closing or reloading the tab (`beforeunload`). The choices are Stay or Discard and leave.
- **Narrow screens:** below about 900 px the section list becomes a drop-down above the content.
- **Read-only and action sections** show no Save or Discard.

## 5. Access: Service Administrators only

**Page.** `canSeePage('settings')` already allows only Service Administrators and platform (deployment)
administrators, in both shells. The API's `may_configure` treats them the same.

**Writes.** Every change goes through `app_settings_service.may_configure`. Workspace Administrators are refused.

**Finding: several reads are open.** These `GET` routes return configuration to **any signed-in user** who
reaches the governance routes. They return the values with `canChange: false`, so nothing can be changed, but the
values can be read:

| Route | Read elsewhere in the app? |
|---|---|
| `/governance/features` | Yes: the create-workspace conversation (partner-domains question) and the group name button (enhanced group view) |
| `/governance/lock-settings` | Business Owners are shown the Service Desk instructions (route docstring) |
| `/governance/approval-override`, `/governance/auto-approval` | To confirm |
| `/governance/governance-approval-templates` | To confirm |
| `/governance/information-barriers`, `/governance/creation-restrictions`, `/governance/initial-approvals` | Not found: users read their own restrictions through `getMyCreationRestrictions` |
| `/governance/m365-archive-mode`, `/governance/blob-archive-mode`, `/governance/migration-mode` | To confirm (archive pages) |
| `/governance/certification-demo` | To confirm |
| `/lifecycle-policy` | Listed as a central read; to confirm (renewal pages) |

Already Service Administrator-only for reading: `/governance/settings`, `/governance/nomination-exclusions`,
`/governance/tenant-sync`, `/governance/lifecycle-runs`.

**Proposed** (needs confirmation, because it changes API responses):
- each configuration `GET` requires `may_configure`, and returns 403 otherwise;
- where another page needs a single value, a narrow read returns only that value:
  - `GET /governance/runtime-flags`: `askPartnerDomains`, `enhancedGroupView`;
  - the Service Desk instructions read for Business Owners;
- tests pin every configuration route as Service Administrator-only, for both GET and PUT.

## 6. Duplicates found (none added)

- **Certification interval.** "Certify *classification* workspaces every" (Workspace requests card) edits the same
  value as the lifecycle policy's "Renew every"; each mirrors the other. Proposed: edit it only in Workspace
  renewal. The stored value and both APIs stay.
- **Guest domains.** Guest renewal's allowed and blocked domains (lifecycle policy) and Guest access domains
  (tenant policies or approved domains) are different settings. They are kept separate, and each links to the other.
- **Theme.** It is a personal, this-browser preference, also in the account menu. It is kept in Display & features,
  marked as personal. It could be removed from Settings if preferred.

## 7. Controlled Ownership section

The values shown must be the real ones. The reference screenshot shows "Enabled · SharePoint, Teams, External
Collaboration · All divisions". UAT today is **Named workspaces only, with 4 named pilots**.

- **Phase A (this change):** the section shows the current deployment state read-only:
  - model;
  - Technical Owner configured;
  - pilot list;
  - mandatory controls;
  - a link to Ownership Reconciliation.
- **Phase B (decision D1 of the rollout plan):** editable configuration as in rollout plan §3, stored in
  `app-settings`, with no migration.

## 8. Implementation outline (after approval)

1. **Split into sections.** Split `settings-page.tsx` into section components, keeping each existing component and
   API call. Add a `SettingsNav`, with section ids, groups and icons, and the `section` query parameter.
2. **Save model.** Add a shared `SectionSaveBar` (dirty count, reason where needed, Discard, Save), and convert the
   save-on-change rows to drafts.
3. **Guard.** Register an unsaved-changes guard with `navigate` in both shells, plus `beforeunload`.
4. **Controlled Ownership.** Phase A, read-only.
5. **API reads.** Tighten the reads (section 5), if confirmed.
6. **Tests.**
   - Unit: guard, draft and save.
   - E2E: every section in each theme; a Workspace Administrator gets 403 on every configuration route and
     cannot open the page.
   - Signed-in UAT check in each theme.

## 9. Decisions requested

| # | Decision |
|---|---|
| S1 | Approve the groups and sections (section 3) |
| S2 | Tighten the open configuration reads to Service Administrators, with narrow reads for the two runtime uses (section 5) |
| S3 | Remove the duplicate certification-interval editor from Workspace requests (section 6) |
| S4 | Keep or remove Theme from Settings |
| S5 | Controlled Ownership: Phase A (read-only) now, Phase B with rollout plan D1 |

## 10. Implemented (28 December 2026)

**Decisions as given:** S1 approved; S2 restrict every configuration read and write to Service Administrators,
with narrow operational reads; S3 remove the duplicate certification-interval editor; S4 remove Theme from
Settings; S5 build the editable Controlled Ownership configuration (rollout plan D1) showing the saved values.

**Layout.** Settings stays one page under Administration › Service Administration. The main sidebar is unchanged.
The page has its own navigation (groups and icons as section 3), one section at a time, with the section in the
address (`?view=settings&section=…`). Below 900 px the navigation becomes a drop-down. "Testing & demonstration"
shows only where its controls are offered.

**Save and Discard.** Every section that changes something has its own Save and Discard:
- rows that saved on change (partner domains, enhanced group view, access-request expiry, guest domain policy,
  owner approvals, two-owner labels, delegated approvers) are now drafts;
- where the endpoints need a reason (Override Approval, governance templates, archive and migration modes,
  automatic approval), one reason field per section is sent with each changed item, in order, and a failure says
  which items were saved;
- nomination exclusions, demonstration resets, Sync now and the certification demo controls are actions, applied
  at once with their own reason, as before.

**Unsaved changes.** `lib/unsaved-guard.ts`. A section with a draft shows a dot in the navigation. Changing
section, the main navigation (`navigate` and `openWorkspace` in both shells) and Refresh ask Stay or Discard and
leave; closing or reloading the tab gets the browser's prompt. Discard never touches the server.

**Lifecycle policy split.** Workspace renewal & recertification and Guest lifecycle each edit their part of the one
policy record; Save sends the stored policy with only that part changed. Workspace renewal is the only place
certification intervals are set.

**Duplicates removed:**
- "Certify … workspaces every" rows (S3). The API now refuses `certificationMonths` on `PUT /governance/features`
  with 422 and a message naming Workspace renewal. The stored value and the lifecycle policy are unchanged.
- Theme (S4). It stays in the account menu.
- **Found during the build:** Administration › Policies also showed the lifecycle policy editor. It is now
  read-only there, with "Change … in Settings" buttons that open the right Settings section. This follows S3
  (one authoritative place); nothing else on the Policies page changed.

**Access (S2).** Every configuration `GET` now refuses anyone but a Service Administrator (403), as the writes
already did: features, approval override, lock settings, automatic approval, certification demo, the three
modes, governance approval templates, information barriers, creation restrictions, initial approvals, tenant
sync, Controlled Ownership, the lifecycle policy and its preview. The only narrow read is
`GET /governance/runtime-flags` (`askPartnerDomains`, `enhancedGroupView`), used by the create-workspace
conversation and the group name button. Business Owners still see the Service Desk instructions through the
lock and renewal responses, which never read lock settings.

**Controlled Ownership.** See `controlled-ownership.md` §2 and the rollout plan §3. Since 28 December (evening):
an explicit All divisions choice, a searchable workspace picker for included and exempt workspaces, an impact
preview that Save requires, and a red banner when the configuration can't be read (it then fails closed).

**Tests.**
- API: `services/api/tests/test_controlled_ownership_config.py` (every configuration read is Service
  Administrator-only; runtime flags; certification months refused; seeding, saving, adoption, exemptions;
  the provisioner follows the decision taken at submission). Six existing tests updated to read as a Service
  Administrator. Full suite: 1983 passed, 38 skipped.
- Browser: `e2e/tests/settings-redesign.spec.ts` (sections in all four themes; narrow drop-down; unsaved-changes
  warning on section change and main navigation; Discard; Controlled Ownership save converts nothing; Policies
  read-only; a Workspace Administrator, a Business Owner and an ordinary user can't open Settings by address and
  get 403 from every configuration read). The eleven existing Settings specs were updated for sections.
- These are local tests. Signed-in UAT validation is listed in the test register (SET1–SET10).
