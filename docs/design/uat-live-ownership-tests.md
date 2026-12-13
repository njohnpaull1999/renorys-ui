# UAT live test preparation: ownership and governance corrections (D4)

Status: **prepared, nothing run.** D4 approved the preparation only. **Every test in sections 3 and 4 needs your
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

## 2. Test identities

| Role | Proposed identity | Notes |
|---|---|---|
| Requester | `renorys.test.workspace@CloudAventa.onmicrosoft.com` | Existing test identity, disabled. Enable it, reset its password, and disable it again afterwards ([renorys-test-identities.md](renorys-test-identities.md)) |
| Owner A (primary) | `renorys.test.multi@CloudAventa.onmicrosoft.com` | Existing test identity, disabled. Same handling |
| Owner B (secondary) | `renorys.test.all@CloudAventa.onmicrosoft.com` | Existing test identity, disabled. Same handling |
| Governance administrator | `CloudAventa@CloudAventa.onmicrosoft.com` | Stays the UAT administrator (D5): oversight only |
| Member | `renorys.test.none@CloudAventa.onmicrosoft.com` | No responsibilities |
| Technical owner (S-tests only) | `RenSpace-TechnicalOwner-UAT@CloudAventa.onmicrosoft.com` | **Doesn't exist yet.** You provision it ([renspace-ownership.md](renspace-ownership.md)) |

**To confirm:**
- The test identities have no Microsoft 365 licences. To open a site or Team as one, it needs a licence for
  the test's duration.
- Please confirm the licence assignment, or choose licensed test users instead.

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
