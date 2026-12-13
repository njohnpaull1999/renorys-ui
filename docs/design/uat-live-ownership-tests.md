# UAT live test preparation: ownership and governance corrections (D4)

Status: **prepared, nothing run.** D4 approved the preparation; the approach was approved in principle on 13 December 2026, and section 2 awaits your confirmation. **Every test in sections 3 and 4 needs your
explicit approval before it runs**, because each one changes access or ownership in UAT. Production is never
used.

## 1. Guard rails

- **UAT only:** `ca-renorys-uat-api` and `ca-renorys-uat-web`, and the CloudAventa tenant's UAT test
  workspaces. Production settings, the production Function App and production workspaces aren't touched.
- **Disposable workspaces only.** Each one is created for the test and named with the prefix
  `UAT-R-TEST-`. No existing workspace is used.
- **R7 is not approved.** No existing permission or ownership is cleaned up retrospectively. That includes
  Cloud Aventa's existing site collection administrator assignments and its owners group memberships
  (56 of 83).
- **Nithish, John Smith and Cloud Aventa** assignments aren't changed. The pending NonRenSpaceTeams
  request isn't processed.
- **No new consent or permission** is granted. Every change goes through RENORYS's existing application
  identity: Graph `Group.ReadWrite.All` app-only, and SharePoint REST app-only with its certificate.
- Nobody signs in as a technical or recovery identity. MFA isn't bypassed and no password is stored.
- Technical ownership enforcement stays off. S1 to S4 below switch it on for named pilot workspaces only, and
  only once you approve them.

## 2. Test identities and workspaces: proposal for your confirmation (13 December 2026)

Read from the CloudAventa directory on 13 December 2026 (Graph, read only: users, licences and service plans,
group memberships, owned objects; nothing changed). The approach was approved in principle; **nothing runs
until you confirm this section.**

### 2.1 What the licences allow

| Licence in the tenant | Seats used / available | Holder |
|---|---|---|
| Microsoft 365 Business Premium (SPB): SharePoint, Exchange, Teams | 1 / 1 | Cloud Aventa |
| Teams Exploratory: SharePoint (Plan 1), Teams | 1 / 1 | John Smith |
| Microsoft 365 Copilot (Business) | 2 / 25 | Cloud Aventa, Daniel Okoro (Copilot service plans only: no SharePoint or Teams of their own) |
| Rights Management ad hoc | 1 | jp (no SharePoint or Teams) |

**There is no free SharePoint or Teams seat**, so no other user can be licensed without buying or freeing one.
Only Cloud Aventa and John Smith can open a SharePoint site or a Team. **Signing in to RENORYS needs no Microsoft
365 licence** (the RENORYS apps don't require assignment), so every RENORYS-side test can use unlicensed test users.

### 2.2 Proposed identities

| Role in the tests | Proposed | Licence | Existing roles and permissions (13 December) | Why |
|---|---|---|---|---|
| Requester | `renorys.test.workspace@` | None | No directory role. Groups: `ren-it` (Microsoft 365 group), RENORYS-TEST-Workspace-Users. Owns nothing | Has the Workspace module, no workspace role: shows the requester isn't made an owner |
| Owner A (primary) | `renorys.test.multi@` | None | No directory role. Groups: `ren-it`, RENORYS-TEST-Workspace-Users, RENORYS-TEST-MultiModule-Users. Owns nothing | Clean history: any ownership seen afterwards came from the test |
| Owner B (secondary) | `renorys.test.all@` | None | No directory role. Groups: `ren-it`, RENORYS-TEST-Workspace-Users, RENORYS-TEST-AllServices-Users. Owns nothing | As above |
| Member | `renorys.test.none@` | None | No directory role. Group: `ren-it`. Owns nothing | No responsibilities |
| Governance administrator | `CloudAventa@` | Business Premium | Global Administrator; UAT governance administrator; existing site and group assignments unchanged (R7 not approved) | Stays administrator (D5). Never chosen as a Business Owner in these tests |
| Licensed member view (T7, T8 only, **optional**) | `John.Smith@` | Teams Exploratory | No directory role. Owns HR-JoeBloggsProject-SCONF, FIN-SmithSite-CONF, IT-SmithTest-INT; member of IT-testing-INT, IT-NonRenSpace-INT and others | The only licensed non-administrator. **His existing assignments wouldn't change**; he would only be added to the disposable workspaces. You earlier said not to modify his assignments, so he is used only if you confirm |
| Not proposed | Daniel Okoro | Copilot only | Owns ten existing workspaces | No SharePoint licence, and a large existing footprint |

The `renorys.test.*` accounts are **enabled** (the identities document said they were created disabled; who
enabled them was not looked up). They have no credentials known to RENORYS or to me. **You** set a temporary
password and MFA for each one you want to sign in with, and disable them afterwards. No password is stored
anywhere by this work.

### 2.3 Proposed disposable workspaces (none exists yet)

All new, created for the tests, and deleted afterwards. No existing business workspace is changed.

| Workspace | Created how | Used by | Removed by |
|---|---|---|---|
| `UAT-R-TEST-01` (Team Site, Internal) | RENORYS Create, by the Requester, Owners A and B | T1, T2, T5, T6; T7 site part | RENORYS delete, then the group's soft-delete is purged by you if wanted |
| `UAT-R-TEST-02` (Microsoft Team, Internal) | RENORYS Create, same people | T7 Team part | As above |
| `UAT-R-TEST-03` (standalone site, no group) | **You**, in the SharePoint admin centre (RENORYS doesn't create standalone sites), with Cloud Aventa as primary administrator | T3 (enrolment), T8, T9 | Unregister in RENORYS, then delete the site in SharePoint |

RENORYS applies its naming convention, so the names become, for example, `IT-UATRTEST01-INT`; the
`UATRTEST` marker identifies them.

**Read-only checks only (no change):** T4 reads the Access tab of existing workspaces where Cloud Aventa is site
collection administrator, for example `IT-TestSite01-INT`.

### 2.4 Permissions

None new. Microsoft 365 changes are made by RENORYS's existing application identity (Graph Group.ReadWrite.All,
SharePoint app-only with its certificate). Your own actions: enable and credential the test accounts, create
`UAT-R-TEST-03`, and for T7–T8 provision the technical owner identity.

### 2.5 What can't be fully tested without another licence

T7 and T8 include "a Business Owner who is a Member can edit but can't open site permissions or Team settings".
Without a licensed non-administrator that part is checked by reading permissions (what the Members group holds)
instead of by signing in, **unless** you confirm John Smith for it. Everything else in T1–T9 is fully testable.

## 3. Tests of the corrections built in this phase (R1 to R6)

| # | Test | Steps | Expected | Rollback |
|---|---|---|---|---|
| **T1** | Explicit owners at creation (R1) | As the Requester, create `UAT-R-TEST-01` and choose Owner A and Owner B | No owner is filled in for you. The requester isn't made an owner. The group's owners are A and B; the requester isn't an owner or member. **Cloud Aventa is not added** as site collection administrator (R2), group owner or member | Delete the workspace (RENORYS delete, then the Microsoft 365 group's soft-delete) |
| **T2** | No site collection administrator on new sites (R2) | Read `UAT-R-TEST-01`'s site administrators read-only: Manage Workspace → Access → "Site administrators" | Only what SharePoint adds by itself (the group owners claim and System Account). Nobody named by RENORYS | — (read only) |
| **T3** | Enrolment with explicit owners (R4) | Register a site you have chosen as disposable; as the administrator, approve its enrolment | Both owner fields start empty and Approve is disabled. Microsoft 365 owners appear only as suggestions. Choosing the same person twice is refused | Unregister the workspace in RENORYS (Microsoft 365 is unchanged) |
| **T4** | Site administrator display (R3) | Open the Access tab of a disposable site whose site collection administrators include someone | They are shown under "Site administrators" as "Site collection administrator", with no Revoke action. System Account isn't listed | — (read only) |
| **T5** | Administrator oversight (R5) | As the administrator, open Access Reviews, Certifications, Home and My Work | Every workspace is listed. "Sign off" and "Review" are offered only for workspaces where Cloud Aventa is a Business Owner or reviewer. Badges count only those | — (read only) |
| **T6** | Escalated review (R5) | As Owner A, sign off `UAT-R-TEST-01` as "Escalated"; then sign it off as the administrator | Owner A can't sign it off clean afterwards. The administrator can | Records only; no Microsoft 365 change |

## 4. Live checks for the Ownership & Recovery design (D3)

[ownership-and-recovery.md](ownership-and-recovery.md) refers to these checks as T7 to T9. They reuse the
scenarios already written in [renspace-ownership.md](renspace-ownership.md), section "Controlled Microsoft 365
validation plan":

| # | Check | Scenario reused | Decides |
|---|---|---|---|
| **T7** | Group-connected site and Team where the technical owner is the only owner | S2, S3, C3, C7 | O1 |
| **T8** | Standalone site with the technical owner as primary administrator | S1, C5 | O2 |
| **T9** | Removing a site administrator's library-root permission | Add and remove one site collection administrator on a disposable site. Then try the library-root `DELETE` and record what SharePoint does | O3 |

Each check needs the technical owner identity, approval, and the pre-change information listed in
renspace-ownership.md ("What is put in front of the owner before any live change").

## 5. Outstanding direct SharePoint permission verification

The Addendum D investigation couldn't read SharePoint directly:
- SharePoint refuses the Azure CLI's user-impersonation token;
- no consent was requested.

**What this phase adds:**
- A read-only path through RENORYS's existing, already authorised application identity: `SharePointSiteAdminReader`.
- It sends a single `GET web/siteusers?$filter=IsSiteAdmin eq true` per site.
- It is used by the Manage Workspace → Access panel.
- It requires no new permission and changes nothing.

**How to complete it:**
1. Deploy the image that contains it; see the delivery report.
2. Signed in to UAT as the administrator, open the Access tab of each workspace you name.

**What remains unverified until then:**
- the site collection administrator list of each existing workspace as SharePoint holds it;
- whether Cloud Aventa's Full Control on those sites comes from a site collection administrator entry, from
  the owners group, or from both. The Entra evidence covers group ownership only.

## 6. Rollback of the configuration changes made in this phase

| Change | Rollback |
|---|---|
| `SITE_COLLECTION_ADMINS` removed from `ca-renorys-uat-api` (revision `--0000028`, 12 December 2026). It was previously set to `CloudAventa@CloudAventa.onmicrosoft.com` | `az containerapp update -g rg-polaris-api -n ca-renorys-uat-api --set-env-vars SITE_COLLECTION_ADMINS=CloudAventa@CloudAventa.onmicrosoft.com` |
| New image deployed with `deploy-uat-image.sh` | Re-run `deploy-uat-image.sh 8e508db` (the image UAT ran before this phase) |
