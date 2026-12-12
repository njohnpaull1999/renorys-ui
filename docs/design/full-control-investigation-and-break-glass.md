# Cloud Aventa's Full Control, System Account, and a break-glass proposal

Part 6 addendum D · 12 December 2026 · **Investigation and proposal only: nothing was changed** in code, in
Microsoft 365, in UAT or in production. Every permission, including Cloud Aventa's and System Account's, is
as it was. Technical ownership enforcement stays OFF.

## 1. Summary

Cloud Aventa is not a required technical account, and RENORYS doesn't need it. Three separate things put it on
the workspaces, and a fourth puts it in the access panel:

| # | Mechanism | What it gives Cloud Aventa | Where |
|---|---|---|---|
| A | **The creator is always the Primary Business Owner.** The Create Workspace flow pre-fills Primary owner with the signed-in person and only asks for a secondary owner "alongside you". Group owners are set only from the request's two Business Owners, so the audit log below shows Cloud Aventa was named on these requests: what happens when it submits them | Business Owner in RENORYS; owner of the Microsoft 365 group (so of the Team, and site collection administrator of the group site through SharePoint's owners claim); member of the workspace's `sg-…-Owners` security group | `components/workspace/live-create-flow.tsx:96` (`primaryOwner: ACTING_USER`) and `:351`; the same in Classic at `:85`. Then `services/runner.py:17` and `providers/graph.py` `create_container` (`owners@odata.bind`) and `assign_owners` |
| B | **`SITE_COLLECTION_ADMINS`**, a setting added on 13 October 2026 at your request ("the user wants `CloudAventa@CloudAventa.onmicrosoft.com` as site collection admin on each new workspace", development log). UAT copies production's value | A **standing** site collection administrator on every site RENORYS creates, whoever its owners are | `providers/graph.py:619-643` `_add_site_admins`, `providers/site_admins.py` (`ensureuser`, then `IsSiteAdmin = true`); `deploy/uat/deploy-uat.sh:152` copies the setting from production |
| C | **`GOVERNANCE_ADMINS`** and the initial Service Administrator are Cloud Aventa in UAT | Sees, is counted for and may sign off every access review and certification | `deploy/uat/deploy-uat.sh:54` (`ADMIN=CloudAventa@…`, hardcoded in the UAT script), `governance_service.py:136-164` |
| D | **The access panel's mapping.** A person holding `owner` on the library root, which is what a site collection administrator or the site creator looks like through Graph, becomes a revocable row: "Document library permission · Full control", under "Additional permission groups and direct assignments" | The row you saw. Since `cf9de04` (12 December) it reads Full control; before, the same row read **Edit** | `providers/workspace_access.py:120-125` (`_library_role`), `:602-637` (`_entries`: no check for site collection administrators or system principals); `components/shared/workspace-access/access-sections.ts:50-55` |

So the Full Control is **real, standing, effective administrator access** (A and B). It is not a temporary
provisioning grant. It is **shown wrongly**: as an ordinary document library grant that an owner is offered to
revoke, rather than as site administration.

## 2. Evidence

**Entra audit log** (`auditLogs/directoryAudits`, read 12 December, as Cloud Aventa through the Azure CLI's
existing sign-in, read only). Every addition of Cloud Aventa to a workspace group in the last 30 days was made by
the RENORYS app **"Polaris Workspace API"** (app ID `5247dfcc-…-c8e98e919487`) itself, app-only, not by a person:

| Time (UTC) | Event | By | Target |
|---|---|---|---|
| 2026-12-05 19:43:05 | Add group; Add owner (Cloud Aventa, Helen Carter) | Polaris Workspace API | `IT-RenoProject-CONF` |
| 2026-12-05 19:43:18 | Add member (Cloud Aventa, Helen Carter) | Polaris Workspace API | `sg-IT-RenoProject-CONF-Owners` |
| 2026-12-05 19:48:50 | Add group; Add owner (Fiona MacLeod, Cloud Aventa) | Polaris Workspace API | `FA-TrudoProject-INT` |
| 2026-12-05 19:49:15 | Add member (Cloud Aventa, Fiona MacLeod) | Polaris Workspace API | `sg-FA-TrudoProject-INT-Owners` |
| 2026-12-05 | The same pattern | Polaris Workspace API | `HR-GramaProject-CONF` and its owners group |
| 2026-12-04 | Add owner and member (Cloud Aventa) | Polaris Workspace API | `RENORYS UAT Team`, `RENORYS UAT SharePoint` |
| 2026-11-19 / 20 | Add owner and member (Cloud Aventa) | Polaris Workspace API | `IT-AnnaTest-INT`, `IT-JPAnnaTest-INT`, `IT-DemoTest-INT` and their owners groups |
| 2026-12-08 | Add owner and member (Cloud Aventa) | **Cloud Aventa in person** | `IT-NonRenSpace-INT`, `NonRenSpaceTeams`: created by hand in Microsoft 365, outside RENORYS |

In 30 days, the app made 8 "add owner" and 8 "add member" changes for Cloud Aventa. Nothing elevated
temporarily and then removed it. There is no event of RENORYS removing Cloud Aventa from anything.

**Group membership now** (Graph, read only):
- RENORYS has 83 workspace owners groups (`sg-…-Owners`). Cloud Aventa is a member of **56** of them:

  | Month created | Groups | With Cloud Aventa |
  |---|---|---|
  | September | 34 | 16 |
  | October | 38 | 33 |
  | November | 4 | 4 |
  | December | 7 | 3 |

- The December groups without Cloud Aventa were created by other people, for example the Joe Bloggs and Smith
  workspaces. **This is why it follows the creator (mechanism A) rather than applying to every workspace.**

**UAT configuration** (`az containerapp show`, plain settings only: no secret was read):

| Setting | Value |
|---|---|
| `SITE_COLLECTION_ADMINS` | `CloudAventa@CloudAventa.onmicrosoft.com` |
| `GOVERNANCE_ADMINS` | `CloudAventa@CloudAventa.onmicrosoft.com` |
| `RENORYS_INITIAL_SERVICE_ADMIN` | Cloud Aventa's object ID |

**Cloud Aventa's directory roles:** Global Administrator, Security Administrator, User Administrator and
Extended Directory User Administrator. It is also the account the Azure CLI is signed in as for UAT deployment.

**Code:** every Microsoft 365 write in provisioning is app-only (`client_credentials` in `providers/graph.py:92-99`;
certificate app-only for SharePoint REST). Delegated (on-behalf-of) tokens are used only to publish agents to the
app catalogue.

**Not available, stated plainly:**
- **SharePoint itself was not read.** The CLI's token is refused by SharePoint ("App is not allowed to call SPO
  with user_impersonation scope"), and getting another would need new consent, which was not requested. So the
  following were **not read live**:
  - the site collection administrator list;
  - the role assignments;
  - the raw library-root permission that produces the Full Control row;
  - System Account's entry.

  The mapping in row D is from the code. The site collection administrator status is from the code, the
  setting and the group ownership, which makes it high confidence but **unverified live**.
- **The Entra audit log keeps 30 days.** For September and October there is no event history, only today's
  membership. The September groups are likely to have been created by production, because UAT did not exist
  then and production and UAT use the same app registration. That cannot be proven from Entra alone.
- **The provisioning step details** ("Assigned 2 owner(s)…; site collection admin: CloudAventa@…") are stored
  in the UAT and production databases. They were not read: that needs database credentials. The UAT console logs
  don't carry them.
- **Which person was recorded as Primary or Secondary Business Owner** for each UAT workspace is in the UAT
  database, which was not read.

## 3. Your questions, answered

| Question | Answer |
|---|---|
| Why does Cloud Aventa appear across the workspaces? | A, B and C above: it created them (and so became Primary Business Owner), it is the configured site collection administrator for every new site, and it is the governance administrator |
| Does RENORYS grant it at creation, registration, enrolment or scanning? | **Creation: yes**, as Business Owner (A) and as `SITE_COLLECTION_ADMINS` (B). **Registration and scanning: no**, they only read. **Enrolment: changes nothing in Microsoft 365**, but it records Business Owners from whoever has owner-level access, **site collection administrators included** (`enrolment_service.py:155-165`, `site_discovery.py:175-179`). So enrolling a site Cloud Aventa administers makes it a Business Owner in RENORYS |
| Delegated authentication, provisioning or temporary elevation? | **Provisioning, app-only.** Not delegated: the audit log names the app, not a person. Not temporary: nothing grants and later removes it |
| Is Cloud Aventa a site collection administrator? | **Yes on RENORYS-created sites: by `SITE_COLLECTION_ADMINS`, and on group sites also as a Microsoft 365 group owner.** Unverified live (SharePoint not readable; see above). Yes on the two hand-made sites, where it created the group |
| Genuine assignment, inheritance, effective admin access, or wrong mapping? | **Genuine and effective administrator access, shown with the wrong label.** A site collection administrator has Full Control everywhere on the site. RENORYS presents it as a direct document library grant and offers to revoke it, which it can't properly do |
| Do temporary provisioning permissions remain? | **No temporary user permission exists.** What remains is by design and permanent: the Business Owners as group owners, `SITE_COLLECTION_ADMINS`, and the app's own site permission (`grant_site_access`, `POST /sites/{id}/permissions` for the app itself), which is an application grant RENORYS needs to govern the site |
| What is System Account? | SharePoint's own internal principal, `SHAREPOINT\system`, shown as "System Account". It is not an Entra user, cannot sign in and holds no licence. It is recorded as the creator, and is a member of the site's Owners group, when a site is created by an app. It is legitimate. RENORYS already locks it ("SharePoint's own account. It can't be removed here.", `domain/group_members.py:202-208`). Not read live, for the same SharePoint reason |
| RENORYS-created and hand-made workspaces differ? | **Yes.** On RENORYS-created sites, Cloud Aventa is a Business Owner if it created the workspace (A), and a site collection administrator on all of them (B). On hand-made sites it holds whatever it gave itself when creating them (owner of `IT-NonRenSpace-INT` and `NonRenSpaceTeams`). `SITE_COLLECTION_ADMINS` is not applied at registration. Enrolment would then record it as a Business Owner (section 3, row 2) |

## 4. Access review eligibility

| Way Cloud Aventa reaches review tasks | Is it legitimate? |
|---|---|
| **Recorded Business Owner** on the workspaces it created (A) | Legitimate under today's rules, but only because the Create flow made it one without asking |
| **`GOVERNANCE_ADMINS`** (C): sees, is counted for and may sign off every review | An administrative oversight right, not a business-owner duty. Defined in configuration, not in the business record |
| **Enrolment** records site collection administrators and owner-level holders as Business Owners | **Not legitimate.** This is Full Control conferring review authority, which the addendum rules out |
| Microsoft 365 group ownership or Full Control alone | **Never used** for tasks, notifications, counters or sign-off: these all read the RENORYS record (`Workspace.role_for`, `governance_service._can_review`) |

**Inconsistencies** in today's rules:
- Administrators can sign off and are counted, but are never notified (`remind_certifications` notifies owners
  and reviewers only).
- Review authority uses `GOVERNANCE_ADMINS`, while most other administration uses RBAC roles. Enrolment
  approvers use both.
- Enrolment's derived owners can't be overridden by the approver: `plan()` always uses them.

## 5. Security implications

1. **A standing Global Administrator holds site collection admin on every new site** (B). It has Full Control
   of all content, now and later, with no review or expiry. This is outside the governed model: no
   certification covers it, and no RENORYS record says why it is there.
2. **That Global Administrator is also a routine Business Owner and approver** (A, C). The person who
   administers the tenant also certifies access to the content, which weakens separation of duties.
3. **The panel offers "Revoke now" on the site administrator row** (D). It sends
   `DELETE /drives/{drive}/root/permissions/{id}`. Depending on SharePoint, this either fails or removes the
   library-level entry while leaving site administration in place. Either way, the owner is misled about what
   they changed.
4. **Enrolment can turn administrators into Business Owners** (section 3), which puts review authority in the
   wrong hands.
5. **Production and UAT share the app registration and `SITE_COLLECTION_ADMINS`.** The behaviour is the same in
   both. Production was not read or changed.

Nothing here suggests compromise: every change was made by RENORYS doing what it was configured and built to do.

## 6. Recommended correction (for approval; nothing done)

| # | Change | Effect |
|---|---|---|
| R1 | **Create Workspace asks for the Primary Business Owner explicitly**, with no default. The requester may choose themselves, but is never added automatically. Two distinct named owners stay mandatory. The Service Administrator and governance administrators are not offered as owners unless they choose themselves | The creator no longer becomes owner by default (A) |
| R2 | **Retire `SITE_COLLECTION_ADMINS` as standing access.** Set it empty in UAT, and later in production by a separate approval. Replace it with break-glass recovery (section 7). Keep the setting readable for a transition and mark it deprecated. Stop `deploy-uat.sh` copying it from production. **Existing site collection admin assignments stay until you approve a clean-up** | No new standing admin (B) |
| R3 | **Show administrators as administrators.** Rows that are site collection administrators, or system principals (`SHAREPOINT\system`, `app@sharepoint`), are listed under "Site administrators and system accounts" as "Site collection administrator · effective Full Control". They are not revocable in the panel, and the reason is given. A real direct library grant stays where it is | The mapping is corrected (D) |
| R4 | **Enrolment no longer derives Business Owners from Full Control or site administration.** The approver names two Business Owners, pre-filled from Microsoft 365 owners only as suggestions they must confirm. What they confirm overrides the derived list | Full Control no longer confers review authority |
| R5 | **One eligibility rule for reviews:** Business Owners (Primary, Secondary) and designated reviewers. It applies alike to task assignment, notifications, counters and sign-off. Administrators get a defined oversight right: view all, and sign off only escalated reviews, as today. That right is drawn from one source (RBAC), not `GOVERNANCE_ADMINS` | Consistent and auditable review authority |
| R6 | **No account hardcoded in deployment.** `deploy-uat.sh`'s `ADMIN=CloudAventa@…` becomes a parameter. UAT's governance administrator should be a named UAT tester, not the tenant's Global Administrator | Cloud Aventa is not built into the model |
| R7 | **Clean-up, later and separately approved, per workspace:** whether Cloud Aventa stays as a Business Owner, a Microsoft 365 owner and a site collection administrator, using an ownership change request (Business Owners) and the break-glass process (administration) | No removal happens without your approval |

R1, R3, R4 and R5 are code changes, about 2 to 3 days with tests. R2 and R6 are configuration and deployment
script changes. None needs a new Microsoft 365 permission: RENORYS already holds `Sites.FullControl.All`,
`Group.ReadWrite.All` and the certificate.

## 7. Proposed break-glass configuration

**Where:** Administration → Workspaces → **Ownership & Recovery**. This is a new page next to Ownership
Reconciliation, which stays as it is. Only the Service Administrator can change it.

**Configuration:**

| Field | Proposal |
|---|---|
| Emergency recovery accounts | 1 to 3 Entra accounts, chosen by object ID from the directory. Each is checked on save and daily: it exists, is enabled, is a cloud-only Member (not a guest, not synced), and is **not** a Business Owner, reviewer, approver, or a RENORYS automation or technical identity. A failed check is shown and alerted, never silently skipped |
| Approvers of a recovery | Two people from the Service Administrator role (or one Service Administrator and a named security contact). The person requesting a recovery can't approve it |
| Maximum duration | Default 4 hours; allowed 1 to 24 |
| Who is told | Service Administrators and the security contact, at request, approval, start, expiry and removal |
| Licence check | The account needs a SharePoint licence to open content. Shown as a readiness item |

**What a break-glass account never gets:** Business Owner status, review or recertification tasks or emails,
approver roles, or any standing permission on any workspace. RENORYS excludes these accounts from every
eligibility rule (R5) by design, not by convention.

**How a recovery runs:**

1. **Trigger:** no valid Business Owner remains, meaning both are disabled, deleted, departed or unresolvable.
   Or the normal route (an ownership change request) cannot run, for example because no eligible approver exists.
   RENORYS shows the condition; it can't be requested when the normal route works.
2. **Request:** choose the workspace, the account and what is needed (site administration, group ownership or
   Team ownership), give a justification, and set a duration within the maximum.
3. **Two approvals**, as above.
4. **Grant**, app-only by RENORYS, time-bound:

   | Platform | What RENORYS does | Already in place |
   |---|---|---|
   | **SharePoint** (any site) | Site collection administrator: `web/ensureuser`, then `IsSiteAdmin = true`, read back to confirm | This mechanism, `site_admins.py`, already works app-only under `Sites.FullControl.All` |
   | **Microsoft 365 group** | Add as owner: `POST /groups/{id}/owners/$ref`. Also add as member if Teams needs it | `Group.ReadWrite.All`, app-only |
   | **Teams** | A Team owner is a group owner: the same call. Teams needs the owner to be a member too, and can take a few minutes to sync. Private and shared channels have their own membership and are **not covered**, as in RenSpace V1 (deferred to V2) | As above |

5. **Use:** the account appoints new Business Owners **through an ownership change request**. Recovery restores
   governance; it doesn't replace it. Everything done is audited against the recovery record.
6. **Removal at expiry, or earlier when done:** RENORYS removes exactly what it granted (`IsSiteAdmin = false`,
   `owners/$ref` delete, and member if added). It verifies the removal and alerts if any step failed. Every step
   is in the audit log.

**Validation done for this proposal, and what is still to validate:**
- **Done:**
  - The SharePoint method is the one RENORYS already runs at creation (B). It succeeded in this tenant: the
    owners groups and the setting show it is in use. The removal call is the same field set to false.
  - The group owner call is the one RENORYS already makes app-only (audit log, section 2).
- **To validate in UAT before build:**
  - adding and removing a site collection administrator on one group site and one standalone site;
  - adding and removing a group owner, and when the Team shows the change;
  - what SharePoint does with `DELETE` on a site administrator's library-root permission (for R3);
  - with Conditional Access, that the recovery accounts can sign in for recovery only. That is a tenant policy for
    your administrators, outside RENORYS.

  These are live changes, so they need your approval and your choice of UAT test accounts and workspaces.

**Relation to tenant emergency-access accounts:** Microsoft recommends tenant-wide emergency access (Global
Administrator) accounts that are excluded from routine use. RENORYS's recovery accounts are for workspace
recovery and don't need any directory role. **Don't reuse the tenant's Global Administrator break-glass accounts
here**: keep the two separate.

## 8. Decisions for you

| # | Decision |
|---|---|
| D1 | Approve R1 to R6 (build in UAT, about 2 to 3 days, with tests); R7 stays a separate later approval |
| D2 | Approve retiring `SITE_COLLECTION_ADMINS` as standing access, UAT first (R2), with existing assignments left as they are |
| D3 | Approve the Ownership & Recovery design in section 7, including two approvers, a 4-hour default and 1 to 3 accounts |
| D4 | Name the UAT test accounts and workspaces for the live validation in section 7, and approve those live add-and-remove tests |
| D5 | Name UAT's governance administrator to replace Cloud Aventa (R6), or confirm Cloud Aventa stays for now |

## Appendix: workspace owners groups and Cloud Aventa

Read from Entra on 12 December 2026. The workspace name is taken from its owners group. "No" means Cloud Aventa
is not a member of the group. The table says nothing about site collection administration, which SharePoint holds.
In this table the September and October groups were created by the same app before UAT existed, so most likely
by production.

| Created | Workspace (from its owners group) | Cloud Aventa in the owners group | Members of the owners group |
|---|---|---|---|
| 2026-09-20 | IT-sdfsdf-INT | No | 0 |
| 2026-09-20 | IT-ljlkjkj-INT | Yes | 1 |
| 2026-09-20 | GA-gadddealsitetest01-CONF | Yes | 1 |
| 2026-09-20 | GA-testteam-INT | Yes | 1 |
| 2026-09-20 | IT-test02-INT | Yes | 1 |
| 2026-09-20 | GA-test03-INT | Yes | 1 |
| 2026-09-20 | IT-test04nrk-INT | No | 1 |
| 2026-09-20 | IT-Polo-INT | Yes | 1 |
| 2026-09-20 | IT-hellou-INT | No | 1 |
| 2026-09-20 | GA-testteam02-INT | Yes | 1 |
| 2026-09-21 | FIN-test05-INT | No | 1 |
| 2026-09-22 | IT-MigrationTarget2200-INT | Yes | 1 |
| 2026-09-22 | IT-AzureMigrationTarget2246-INT | Yes | 2 |
| 2026-09-22 | HR-test10-INT | No | 1 |
| 2026-09-22 | IT-test11-INT | Yes | 2 |
| 2026-09-22 | WM-test13-INT | Yes | 1 |
| 2026-09-24 | IT-test15-INT | No | 1 |
| 2026-09-25 | WM-Mytest15-INT | Yes | 2 |
| 2026-09-25 | COMP-Test15-CONF | No | 1 |
| 2026-09-26 | FA-test17-CONF | No | 1 |
| 2026-09-26 | GA-templatetest001-CONF | No | 1 |
| 2026-09-26 | IT-TemplateE2E01-INT | No | 2 |
| 2026-09-26 | FA-testtemplate01-CONF | No | 1 |
| 2026-09-26 | FA-TemplatTest02-CONF | No | 1 |
| 2026-09-26 | WM-test16-INT | No | 1 |
| 2026-09-26 | FIN-TEST18-SCONF | No | 1 |
| 2026-09-26 | FA-test19-INT | No | 1 |
| 2026-09-26 | FIN-test20-INT | No | 1 |
| 2026-09-27 | FIN-MyTest27092026-SCONF | No | 2 |
| 2026-09-28 | IT-Test29092026-INT | Yes | 2 |
| 2026-09-28 | FA-Test29092026A-INT | No | 2 |
| 2026-09-28 | GA-GADDDealASep-CONF | Yes | 2 |
| 2026-09-28 | WM-test22-INT | Yes | 2 |
| 2026-09-29 | GA-JPRTest2-CONF | Yes | 2 |
| 2026-10-03 | FA-SensitivityLabelTest-INT | Yes | 2 |
| 2026-10-03 | GA-LabelE2E20261003120229-INT | No | 1 |
| 2026-10-03 | FA-SensitivityLabelTest2-INT | Yes | 2 |
| 2026-10-03 | WM-SensitivityLabelTest3-INT | Yes | 2 |
| 2026-10-03 | WM-testing1234-INT | No | 2 |
| 2026-10-03 | GA-TestTemplatedSite1-SCONF | Yes | 2 |
| 2026-10-03 | GA-LabelE2E20261003133131-INT | Yes | 2 |
| 2026-10-03 | FA-testing24-CONF | No | 2 |
| 2026-10-03 | FA-Test03102026-SCONF | Yes | 2 |
| 2026-10-03 | IT-03102026A-CONF | Yes | 2 |
| 2026-10-03 | IT-Testing24-CONF | Yes | 2 |
| 2026-10-03 | GA-GADDTest05-SCONF | Yes | 2 |
| 2026-10-03 | HR-Test03102026C-SCONF | No | 2 |
| 2026-10-03 | GA-FirstTest-CONF | Yes | 2 |
| 2026-10-05 | IT-E2EPartner10052130-CONF | No | 2 |
| 2026-10-05 | IT-GDPRTEST-CONF | Yes | 2 |
| 2026-10-06 | IT-GDPRPIITEST-INT | Yes | 2 |
| 2026-10-06 | IT-testnewui-INT | Yes | 2 |
| 2026-10-07 | IT-07102026Test-CONF | Yes | 2 |
| 2026-10-07 | IT-Externalsitetestlatest-INT | Yes | 2 |
| 2026-10-07 | IT-testingrr-SCONF | Yes | 2 |
| 2026-10-07 | IT-dmstest-INT | Yes | 2 |
| 2026-10-07 | IT-dmstest2-INT | Yes | 2 |
| 2026-10-08 | IT-DMSDemoSite001-INT | Yes | 2 |
| 2026-10-09 | GA-GADDDemosite-CONF | Yes | 2 |
| 2026-10-12 | IT-EXT-SampleExternal | Yes | 2 |
| 2026-10-12 | IT-DMSDemoSite-INT | Yes | 2 |
| 2026-10-13 | IT-EXT-ExternalClientCollaboration | Yes | 2 |
| 2026-10-13 | IT-outsidecollab-EXT | Yes | 2 |
| 2026-10-13 | FA-FAConfitest-SCONF | Yes | 2 |
| 2026-10-14 | IT-DemoSite002-INT | Yes | 2 |
| 2026-10-15 | IT-fdgdgf-CONF | Yes | 2 |
| 2026-10-15 | IT-RoboProject-INT | Yes | 2 |
| 2026-10-17 | FA-AssetManagementDemo-SCONF | Yes | 2 |
| 2026-10-19 | IT-TestSite01-INT | Yes | 2 |
| 2026-10-19 | GA-TestExternalSite01-EXT | Yes | 2 |
| 2026-10-19 | GA-ExternalTestSite03-EXT | Yes | 2 |
| 2026-10-23 | IT-demosite-INT | Yes | 2 |
| 2026-11-03 | IT-testing-INT | Yes | 2 |
| 2026-11-19 | IT-JPAnnaTest-INT | Yes | 2 |
| 2026-11-19 | IT-AnnaTest-INT | Yes | 2 |
| 2026-11-20 | IT-DemoTest-INT | Yes | 2 |
| 2026-12-04 | IT-MyTestSite-CONF | No | 2 |
| 2026-12-05 | IT-RenoProject-CONF | Yes | 2 |
| 2026-12-05 | FA-TrudoProject-INT | Yes | 2 |
| 2026-12-05 | HR-GramaProject-CONF | Yes | 2 |
| 2026-12-06 | HR-JoeBloggsProject-SCONF | No | 2 |
| 2026-12-07 | FIN-SmithSite-CONF | No | 2 |
| 2026-12-10 | IT-SmithTest-INT | No | 2 |
